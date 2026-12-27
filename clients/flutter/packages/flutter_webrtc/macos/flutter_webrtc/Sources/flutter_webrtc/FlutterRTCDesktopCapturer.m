#import "FlutterRTCDesktopCapturer.h"

#if TARGET_OS_IPHONE
#import <ReplayKit/ReplayKit.h>
#import <UIKit/UIKit.h>
#import "FlutterBroadcastScreenCapturer.h"
#import "FlutterRPScreenRecorder.h"
#endif

#import "VideoProcessingAdapter.h"
#import "LocalVideoTrack.h"
#import "LocalAudioTrack.h"
#import "ScreenAudioTrackCapturer.h"
#if TARGET_OS_OSX
#import "FlutterScreenCaptureKitCapturer.h"
#import "FlutterScreenShareResolutionProcessor.h"
#import "FlutterScreenCaptureDiagnostics.h"
#import "FlutterScreenCapturePolicy.h"
#endif

#if TARGET_OS_OSX
RTCDesktopMediaList* _screen = nil;
RTCDesktopMediaList* _window = nil;
NSArray<RTCDesktopSource*>* _captureSources;
#endif

@implementation FlutterWebRTCPlugin (DesktopCapturer)

- (void)getDisplayMedia:(NSDictionary*)constraints result:(FlutterResult)result {
  id audioConstraint = constraints[@"audio"];
  BOOL captureScreenAudio = [audioConstraint isKindOfClass:[NSNumber class]]
                                ? [audioConstraint boolValue]
                                : [audioConstraint isKindOfClass:[NSDictionary class]];
  NSString* mediaStreamId = [[NSUUID UUID] UUIDString];
  RTCMediaStream* mediaStream = [self.peerConnectionFactory mediaStreamWithStreamId:mediaStreamId];
  RTCVideoSource* videoSource = [self.peerConnectionFactory videoSourceForScreenCast:YES];
  NSString* trackUUID = [[NSUUID UUID] UUIDString];
  VideoProcessingAdapter *videoProcessingAdapter = [[VideoProcessingAdapter alloc] initWithRTCVideoSource:videoSource];
  __block FlutterScreenAudioTrackCapturer *screenAudioCapturer = nil;
  __block BOOL deferMediaStreamResult = NO;
  __block BOOL completedMediaStream = NO;
  void (^completeMediaStream)(void) = ^{
    if (completedMediaStream) return;
    completedMediaStream = YES;
    RTCVideoTrack* videoTrack = [self.peerConnectionFactory videoTrackWithSource:videoSource
                                                                         trackId:trackUUID];
    [mediaStream addVideoTrack:videoTrack];

    LocalVideoTrack *localVideoTrack = [[LocalVideoTrack alloc] initWithTrack:videoTrack
                                                               videoProcessing:videoProcessingAdapter];
    [self.localTracks setObject:localVideoTrack forKey:trackUUID];

    NSMutableArray* audioTracks = [NSMutableArray array];
    NSMutableArray* videoTracks = [NSMutableArray array];
    for (RTCVideoTrack* track in mediaStream.videoTracks) {
      [videoTracks addObject:@{
        @"id" : track.trackId,
        @"kind" : track.kind,
        @"label" : track.trackId,
        @"enabled" : @(track.isEnabled),
        @"remote" : @(YES),
        @"readyState" : @"live"
      }];
    }

    if (screenAudioCapturer.audioTrack != nil) {
      RTCAudioTrack *audioTrack = screenAudioCapturer.audioTrack;
      [mediaStream addAudioTrack:audioTrack];
      LocalAudioTrack *localAudioTrack = [[LocalAudioTrack alloc] initWithTrack:audioTrack];
      [self.localTracks setObject:localAudioTrack forKey:audioTrack.trackId];
      [audioTracks addObject:@{
        @"id" : audioTrack.trackId,
        @"kind" : audioTrack.kind,
        @"label" : audioTrack.trackId,
        @"enabled" : @(audioTrack.isEnabled),
        @"remote" : @(NO),
        @"readyState" : @"live"
      }];
    }

    self.localStreams[mediaStreamId] = mediaStream;
    result(@{@"streamId" : mediaStreamId,
             @"audioTracks" : audioTracks,
             @"videoTracks" : videoTracks});
  };
  
#if TARGET_OS_IPHONE
  BOOL useBroadcastExtension = false;
  BOOL presentBroadcastPicker = false;

  id videoConstraints = constraints[@"video"];
  if ([videoConstraints isKindOfClass:[NSDictionary class]]) {
    // constraints.video.deviceId
    useBroadcastExtension =
        [((NSDictionary*)videoConstraints)[@"deviceId"] hasPrefix:@"broadcast"];
    presentBroadcastPicker =
        useBroadcastExtension &&
        ![((NSDictionary*)videoConstraints)[@"deviceId"] hasSuffix:@"-manual"];
  }

  id screenCapturer;

  if (useBroadcastExtension) {
    screenCapturer = [[FlutterBroadcastScreenCapturer alloc] initWithDelegate:videoProcessingAdapter];
  } else {
    screenCapturer = [[FlutterRPScreenRecorder alloc] initWithDelegate:[videoProcessingAdapter source]];
  }

  [screenCapturer startCapture];
  NSLog(@"start %@ capture", useBroadcastExtension ? @"broadcast" : @"replykit");

  self.videoCapturerStopHandlers[trackUUID] = ^(CompletionHandler handler) {
    NSLog(@"stop %@ capture, trackID %@", useBroadcastExtension ? @"broadcast" : @"replykit",
          trackUUID);
    [screenCapturer stopCaptureWithCompletionHandler:handler];
  };

  if (presentBroadcastPicker) {
    NSString* extension =
        [[[NSBundle mainBundle] infoDictionary] valueForKey:kRTCScreenSharingExtension];

    RPSystemBroadcastPickerView* picker = [[RPSystemBroadcastPickerView alloc] init];
    picker.showsMicrophoneButton = false;
    if (extension) {
      picker.preferredExtension = extension;
    } else {
      NSLog(@"Not able to find the %@ key", kRTCScreenSharingExtension);
    }
    UIButton* button = nil;
    for (UIView* subview in picker.subviews) {
      if ([subview isKindOfClass:[UIButton class]]) {
        button = (UIButton*)subview;
        break;
      }
    }

    if (button != nil) {
      [button sendActionsForControlEvents:UIControlEventTouchUpInside];
    } else {
      NSLog(@"Unable to find button in RPSystemBroadcastPickerView");
    }
  }
#endif

#if TARGET_OS_OSX
  if (captureScreenAudio) {
    if (@available(macOS 13.0, *)) {
    } else {
      result([FlutterError errorWithCode:@"SCREEN_AUDIO_UNAVAILABLE"
                                 message:@"System audio capture requires macOS 13 or later."
                                 details:nil]);
      return;
    }
  }
  /* example for constraints:
      {
          'audio': false,
          'video": {
              'deviceId':  {'exact': sourceId},
              'mandatory': {
                  'frameRate': 30.0
              },
          }
      }
  */
  NSString* sourceId = nil;
  BOOL useDefaultScreen = NO;
  NSInteger fps = 30;
  NSInteger maximumResolution = 0;
  NSInteger maximumShortEdge = 0;
  NSString *captureEngine = @"baseline";
  BOOL captureDiagnosticsEnabled = YES;
  id videoConstraints = constraints[@"video"];
  if ([videoConstraints isKindOfClass:[NSNumber class]] && [videoConstraints boolValue] == YES) {
    useDefaultScreen = YES;
  } else if ([videoConstraints isKindOfClass:[NSDictionary class]]) {
    id requestedWidth = videoConstraints[@"width"];
    id requestedHeight = videoConstraints[@"height"];
    NSInteger width = [requestedWidth respondsToSelector:@selector(integerValue)]
                          ? [requestedWidth integerValue]
                          : 0;
    NSInteger height = [requestedHeight respondsToSelector:@selector(integerValue)]
                           ? [requestedHeight integerValue]
                           : 0;
    maximumResolution = MAX(width, height);
    maximumShortEdge = MIN(width, height);
    NSDictionary* deviceId = videoConstraints[@"deviceId"];
    if (deviceId != nil && [deviceId isKindOfClass:[NSDictionary class]]) {
      if (deviceId[@"exact"] != nil) {
        sourceId = deviceId[@"exact"];
        if (![sourceId isKindOfClass:NSString.class] || sourceId.length == 0) {
          result([FlutterError errorWithCode:@"SCREEN_CAPTURE_SOURCE_MISSING" message:@"Selected capture source unavailable" details:nil]);
          return;
        }
      }
    } else {
      // fall back to default screen if no deviceId is specified
      useDefaultScreen = YES;
    }
    id mandatory = videoConstraints[@"mandatory"];
    if (mandatory != nil && [mandatory isKindOfClass:[NSDictionary class]]) {
      id requestedEngine = mandatory[@"captureEngine"];
      if (requestedEngine != nil) {
        if (![requestedEngine isKindOfClass:NSString.class]
            || ![@[@"baseline", @"screen_capture_kit"] containsObject:requestedEngine]) {
          result([FlutterError errorWithCode:@"SCREEN_CAPTURE_ENGINE_INVALID" message:@"Unsupported capture engine" details:nil]);
          return;
        }
        captureEngine = requestedEngine;
      }
      id diagnosticsEnabled = mandatory[@"captureDiagnosticsEnabled"];
      if ([diagnosticsEnabled isKindOfClass:NSNumber.class]) captureDiagnosticsEnabled = [diagnosticsEnabled boolValue];
      id frameRate = mandatory[@"frameRate"];
      if (frameRate != nil && [frameRate isKindOfClass:[NSNumber class]]) {
        fps = [frameRate integerValue];
      }
    }
  }
  BOOL screenCaptureKitSupported = NO;
  if (@available(macOS 13.0, *)) screenCaptureKitSupported = YES;
  BOOL candidateCapture = FlutterScreenCaptureKitWindowRequested(
      captureEngine, screenCaptureKitSupported);
  RTCDesktopCapturer* desktopCapturer;
  FlutterScreenCaptureKitCapturer* screenCaptureKitCapturer = nil;
  FlutterScreenCaptureKitCapturer* audioOnlyCapturer = nil;
  RTCDesktopSource* source = nil;
  BOOL useScreenCaptureKit = NO;

  if (useDefaultScreen) {
    useScreenCaptureKit = YES;
  } else {
    source = [self getSourceById:sourceId];
    if (source == nil) {
      result([FlutterError errorWithCode:@"SCREEN_CAPTURE_SOURCE_MISSING" message:@"Selected capture source unavailable" details:nil]);
      return;
    }
    if (source.sourceType == RTCDesktopSourceTypeScreen || candidateCapture) {
      useScreenCaptureKit = YES;
    } else {
      desktopCapturer = [[RTCDesktopCapturer alloc] initWithSource:source
                                                          delegate:self
                                                   captureDelegate:videoProcessingAdapter];
    }
  }

  FlutterScreenShareResolutionProcessor *resolutionProcessor = nil;
  if (maximumResolution > 0) {
    resolutionProcessor =
        [[FlutterScreenShareResolutionProcessor alloc]
            initWithMaximumResolution:maximumResolution];
    [videoProcessingAdapter addProcessing:resolutionProcessor];
  }

  FlutterScreenCaptureDiagnostics *captureDiagnostics = captureDiagnosticsEnabled ? [FlutterScreenCaptureDiagnostics new] : nil;
  BOOL modernScreenCapture = NO;
  if (@available(macOS 13.0, *)) modernScreenCapture = useScreenCaptureKit;
  NSUInteger captureGeneration = [captureDiagnostics beginWithEngine:
      modernScreenCapture ? @"screen_capture_kit" : @"rtc_desktop_capturer"
      sourceClass:(useDefaultScreen || source.sourceType == RTCDesktopSourceTypeScreen) ? @"display" : @"window"];
  videoProcessingAdapter.captureDiagnostics = captureDiagnostics;
  videoProcessingAdapter.captureGeneration = captureGeneration;
  resolutionProcessor.captureDiagnostics = captureDiagnostics;
  resolutionProcessor.diagnosticsGeneration = captureGeneration;

  if (useScreenCaptureKit) {
    // ScreenCaptureKit can create a live track without delivering frames on
    // macOS Monterey. Use the legacy WebRTC capturer on macOS 12.x.
    if (@available(macOS 13.0, *)) {
      screenCaptureKitCapturer =
          [[FlutterScreenCaptureKitCapturer alloc] initWithDelegate:videoProcessingAdapter
                                                  maximumShortEdge:maximumShortEdge];
      screenCaptureKitCapturer.captureDiagnostics = captureDiagnostics;
      screenCaptureKitCapturer.diagnosticsGeneration = captureGeneration;
      videoProcessingAdapter.captureRecordsSourceFrames = NO;
      __weak FlutterWebRTCPlugin *weakPlugin = self;
      screenCaptureKitCapturer.onCaptureEnded = ^{
        FlutterWebRTCPlugin *plugin = weakPlugin;
        id<LocalTrack> localTrack = plugin.localTracks[trackUUID];
        if (localTrack) localTrack.track.isEnabled = NO;
        postEvent(plugin.eventSink, @{@"onTrackEnded": @{@"trackId": trackUUID}});
      };
      deferMediaStreamResult = YES;
      if (captureScreenAudio) {
        screenAudioCapturer = [[FlutterScreenAudioTrackCapturer alloc]
            initWithFactory:self.peerConnectionFactory];
        screenCaptureKitCapturer.screenAudioCapturer = screenAudioCapturer;
        deferMediaStreamResult = YES;
      }
      [screenCaptureKitCapturer startCaptureWithFPS:fps
                                 maximumResolution:maximumResolution
                                           sourceId:sourceId
                                        sourceClass:(useDefaultScreen || source.sourceType == RTCDesktopSourceTypeScreen) ? @"display" : @"window"
                                          onStarted:^(NSError * _Nullable error) {
                                            if (error != nil) {
                                                [screenCaptureKitCapturer stopCaptureWithCompletion:^{
                                                  [screenAudioCapturer stop];
                                                  dispatch_async(dispatch_get_main_queue(), ^{
                                                    [self.videoCapturerStopHandlers removeObjectForKey:trackUUID];
                                                    result([FlutterError
                                                        errorWithCode:@"SCREEN_CAPTURE_FAILED"
                                                             message:@"Screen capture failed before readiness"
                                                             details:nil]);
                                                  });
                                                }];
                                                return;
                                            } else {
                                              dispatch_async(dispatch_get_main_queue(), completeMediaStream);
                                            }
                                          }];
    } else {
      NSLog(@"ScreenCaptureKit unavailable or unsupported, falling back to RTCDesktopCapturer");
      if (source != nil) {
        // Retain the source selected in the Flutter chooser on macOS versions
        // where ScreenCaptureKit's frame path cannot be used. In particular,
        // do not silently replace a secondary display with the primary one.
        desktopCapturer = [[RTCDesktopCapturer alloc] initWithSource:source
                                                             delegate:self
                                                      captureDelegate:videoProcessingAdapter];
      } else {
        desktopCapturer = [[RTCDesktopCapturer alloc] initWithDefaultScreen:self
                                                              captureDelegate:videoProcessingAdapter];
      }
    }
  }

  if (captureScreenAudio && screenAudioCapturer == nil) {
    if (@available(macOS 13.0, *)) {
      screenAudioCapturer = [[FlutterScreenAudioTrackCapturer alloc]
          initWithFactory:self.peerConnectionFactory];
      audioOnlyCapturer = [[FlutterScreenCaptureKitCapturer alloc]
          initWithDelegate:videoProcessingAdapter];
      audioOnlyCapturer.screenAudioCapturer = screenAudioCapturer;
      NSString* audioSourceId = source.sourceType == RTCDesktopSourceTypeScreen ? sourceId : nil;
      deferMediaStreamResult = YES;
      [audioOnlyCapturer startAudioCaptureWithSourceId:audioSourceId
                                             onStarted:^(NSError* _Nullable error) {
                                               if (error != nil) {
                                                 NSLog(@"ScreenCaptureKit audio start failed: %@", error);
                                                 [desktopCapturer stopCapture];
                                                 [audioOnlyCapturer stopCaptureWithCompletion:^{
                                                   [screenAudioCapturer stop];
                                                   dispatch_async(dispatch_get_main_queue(), ^{
                                                     [self.videoCapturerStopHandlers removeObjectForKey:trackUUID];
                                                     result([FlutterError
                                                         errorWithCode:@"SCREEN_AUDIO_CAPTURE_FAILED"
                                                              message:error.localizedDescription
                                                              details:nil]);
                                                   });
                                                 }];
                                                 return;
                                               }
                                               dispatch_async(dispatch_get_main_queue(), completeMediaStream);
                                             }];
    }
  }

  if (screenCaptureKitCapturer == nil) {
    [desktopCapturer startCaptureWithFPS:fps];

    self.videoCapturerStopHandlers[trackUUID] = ^(CompletionHandler handler) {
      videoProcessingAdapter.captureStopped = YES;
      [captureDiagnostics stop];
      [desktopCapturer stopCaptureWithCompletionHandler:^{
        if (audioOnlyCapturer != nil) [audioOnlyCapturer stopCaptureWithCompletion:handler];
        else handler();
      }];
    };
  } else {
    self.videoCapturerStopHandlers[trackUUID] = ^(CompletionHandler handler) {
      videoProcessingAdapter.captureStopped = YES;
      [screenCaptureKitCapturer stopCaptureWithCompletion:handler];
    };
  }
#endif
  if (!deferMediaStreamResult) {
    completeMediaStream();
  }
}

- (void)getDesktopSources:(NSDictionary*)argsMap result:(FlutterResult)result {
#if TARGET_OS_OSX
  NSLog(@"getDesktopSources");

  NSArray* types = [argsMap objectForKey:@"types"];
  if (types == nil) {
    result([FlutterError errorWithCode:@"ERROR" message:@"types is required" details:nil]);
    return;
  }

  if (![self buildDesktopSourcesListWithTypes:types forceReload:YES result:result]) {
    NSLog(@"getDesktopSources failed.");
    return;
  }

  NSMutableArray* sources = [NSMutableArray array];
  NSEnumerator* enumerator = [_captureSources objectEnumerator];
  RTCDesktopSource* object;
  while ((object = enumerator.nextObject) != nil) {
    /*NSData *data = nil;
    if([object thumbnail]) {
        data = [[NSData alloc] init];
        NSImage *resizedImg = [self resizeImage:[object thumbnail] forSize:NSMakeSize(320, 180)];
        data = [resizedImg TIFFRepresentation];
    }*/
    [sources addObject:@{
      @"id" : object.sourceId,
      @"name" : object.name,
      @"thumbnailSize" : @{@"width" : @0, @"height" : @0},
      @"type" : object.sourceType == RTCDesktopSourceTypeScreen ? @"screen" : @"window",
      //@"thumbnail": data,
    }];
  }
  result(@{@"sources" : sources});
#else
  result([FlutterError errorWithCode:@"ERROR" message:@"Not supported on iOS" details:nil]);
#endif
}

- (void)getDesktopSourceThumbnail:(NSDictionary*)argsMap result:(FlutterResult)result {
#if TARGET_OS_OSX
  NSLog(@"getDesktopSourceThumbnail");
  NSString* sourceId = argsMap[@"sourceId"];
  RTCDesktopSource* object = [self getSourceById:sourceId];
  if (object == nil) {
    result(@{@"error" : @"No source found"});
    return;
  }
  NSImage* image = [object UpdateThumbnail];
  if (image != nil) {
    NSImage* resizedImg = [self resizeImage:image forSize:NSMakeSize(320, 180)];
    NSData* data = [resizedImg TIFFRepresentation];
    result(data);
  } else {
    result(@{@"error" : @"No thumbnail found"});
  }

#else
  result([FlutterError errorWithCode:@"ERROR" message:@"Not supported on iOS" details:nil]);
#endif
}

- (void)updateDesktopSources:(NSDictionary*)argsMap result:(FlutterResult)result {
#if TARGET_OS_OSX
  NSLog(@"updateDesktopSources");
  NSArray* types = [argsMap objectForKey:@"types"];
  if (types == nil) {
    result([FlutterError errorWithCode:@"ERROR" message:@"types is required" details:nil]);
    return;
  }
  if (![self buildDesktopSourcesListWithTypes:types forceReload:NO result:result]) {
    NSLog(@"updateDesktopSources failed.");
    return;
  }
  result(@{@"result" : @YES});
#else
  result([FlutterError errorWithCode:@"ERROR" message:@"Not supported on iOS" details:nil]);
#endif
}

#if TARGET_OS_OSX
- (NSImage*)resizeImage:(NSImage*)sourceImage forSize:(CGSize)targetSize {
  CGSize imageSize = sourceImage.size;
  CGFloat width = imageSize.width;
  CGFloat height = imageSize.height;
  CGFloat targetWidth = targetSize.width;
  CGFloat targetHeight = targetSize.height;
  CGFloat scaleFactor = 0.0;
  CGFloat scaledWidth = targetWidth;
  CGFloat scaledHeight = targetHeight;
  CGPoint thumbnailPoint = CGPointMake(0.0, 0.0);

  if (CGSizeEqualToSize(imageSize, targetSize) == NO) {
    CGFloat widthFactor = targetWidth / width;
    CGFloat heightFactor = targetHeight / height;

    // scale to fit the longer
    scaleFactor = (widthFactor > heightFactor) ? widthFactor : heightFactor;
    scaledWidth = ceil(width * scaleFactor);
    scaledHeight = ceil(height * scaleFactor);

    // center the image
    if (widthFactor > heightFactor) {
      thumbnailPoint.y = (targetHeight - scaledHeight) * 0.5;
    } else if (widthFactor < heightFactor) {
      thumbnailPoint.x = (targetWidth - scaledWidth) * 0.5;
    }
  }

  NSImage* newImage = [[NSImage alloc] initWithSize:NSMakeSize(scaledWidth, scaledHeight)];
  CGRect thumbnailRect = {thumbnailPoint, {scaledWidth, scaledHeight}};
  NSRect imageRect = NSMakeRect(0.0, 0.0, width, height);

  [newImage lockFocus];
    [sourceImage drawInRect:thumbnailRect fromRect:imageRect operation:NSCompositingOperationCopy fraction:1.0];
  [newImage unlockFocus];

  return newImage;
}

- (RTCDesktopSource*)getSourceById:(NSString*)sourceId {
  NSEnumerator* enumerator = [_captureSources objectEnumerator];
  RTCDesktopSource* object;
  while ((object = enumerator.nextObject) != nil) {
    if ([sourceId isEqualToString:object.sourceId]) {
      return object;
    }
  }
  return nil;
}

- (BOOL)buildDesktopSourcesListWithTypes:(NSArray*)types
                             forceReload:(BOOL)forceReload
                                  result:(FlutterResult)result {
  BOOL captureWindow = NO;
  BOOL captureScreen = NO;
  _captureSources = [NSMutableArray array];

  NSEnumerator* typesEnumerator = [types objectEnumerator];
  NSString* type;
  while ((type = typesEnumerator.nextObject) != nil) {
    if ([type isEqualToString:@"screen"]) {
      captureScreen = YES;
    } else if ([type isEqualToString:@"window"]) {
      captureWindow = YES;
    } else {
      result([FlutterError errorWithCode:@"ERROR" message:@"Invalid type" details:nil]);
      return NO;
    }
  }

  if (!captureWindow && !captureScreen) {
    result([FlutterError errorWithCode:@"ERROR"
                               message:@"At least one type is required"
                               details:nil]);
    return NO;
  }

  if (forceReload) {
    _screen = nil;
    _window = nil;
  }

  if (captureWindow) {
    if (!_window)
      _window = [[RTCDesktopMediaList alloc] initWithType:RTCDesktopSourceTypeWindow delegate:self];
    [_window UpdateSourceList:forceReload updateAllThumbnails:YES];
    NSArray<RTCDesktopSource*>* sources = [_window getSources];
    _captureSources = [_captureSources arrayByAddingObjectsFromArray:sources];
  }
  if (captureScreen) {
    if (!_screen)
      _screen = [[RTCDesktopMediaList alloc] initWithType:RTCDesktopSourceTypeScreen delegate:self];
    [_screen UpdateSourceList:forceReload updateAllThumbnails:YES];
    NSArray<RTCDesktopSource*>* sources = [_screen getSources];
    _captureSources = [_captureSources arrayByAddingObjectsFromArray:sources];
  }
  NSLog(@"captureSources: %lu", [_captureSources count]);
  return YES;
}

#pragma mark - RTCDesktopMediaListDelegate delegate

#pragma clang diagnostic ignored "-Wobjc-protocol-method-implementation"
- (void)didDesktopSourceAdded:(RTC_OBJC_TYPE(RTCDesktopSource) *)source {
  // NSLog(@"didDesktopSourceAdded: %@, id %@", source.name, source.sourceId);
  if (self.eventSink) {
    NSImage* image = [source UpdateThumbnail];
    NSData* data = [[NSData alloc] init];
    if (image != nil) {
      NSImage* resizedImg = [self resizeImage:image forSize:NSMakeSize(320, 180)];
      data = [resizedImg TIFFRepresentation];
    }
    postEvent(self.eventSink, @{
      @"event" : @"desktopSourceAdded",
      @"id" : source.sourceId,
      @"name" : source.name,
      @"thumbnailSize" : @{@"width" : @0, @"height" : @0},
      @"type" : source.sourceType == RTCDesktopSourceTypeScreen ? @"screen" : @"window",
      @"thumbnail" : data
    });
  }
}

#pragma clang diagnostic ignored "-Wobjc-protocol-method-implementation"
- (void)didDesktopSourceRemoved:(RTC_OBJC_TYPE(RTCDesktopSource) *)source {
  // NSLog(@"didDesktopSourceRemoved: %@, id %@", source.name, source.sourceId);
  if (self.eventSink) {
    postEvent(self.eventSink, @{
      @"event" : @"desktopSourceRemoved",
      @"id" : source.sourceId,
    });
  }
}

#pragma clang diagnostic ignored "-Wobjc-protocol-method-implementation"
- (void)didDesktopSourceNameChanged:(RTC_OBJC_TYPE(RTCDesktopSource) *)source {
  // NSLog(@"didDesktopSourceNameChanged: %@, id %@", source.name, source.sourceId);
  if (self.eventSink) {
    postEvent(self.eventSink, @{
      @"event" : @"desktopSourceNameChanged",
      @"id" : source.sourceId,
      @"name" : source.name,
    });
  }
}

#pragma clang diagnostic ignored "-Wobjc-protocol-method-implementation"
- (void)didDesktopSourceThumbnailChanged:(RTC_OBJC_TYPE(RTCDesktopSource) *)source {
  // NSLog(@"didDesktopSourceThumbnailChanged: %@, id %@", source.name, source.sourceId);
  if (self.eventSink) {
    NSImage* resizedImg = [self resizeImage:[source thumbnail] forSize:NSMakeSize(320, 180)];
    NSData* data = [resizedImg TIFFRepresentation];
    postEvent(self.eventSink, @{
      @"event" : @"desktopSourceThumbnailChanged",
      @"id" : source.sourceId,
      @"thumbnail" : data
    });
  }
}

#pragma mark - RTCDesktopCapturerDelegate delegate

- (void)didSourceCaptureStart:(RTCDesktopCapturer*)capturer {
  NSLog(@"didSourceCaptureStart");
}

- (void)didSourceCapturePaused:(RTCDesktopCapturer*)capturer {
  NSLog(@"didSourceCapturePaused");
}

- (void)didSourceCaptureStop:(RTCDesktopCapturer*)capturer {
  NSLog(@"didSourceCaptureStop");
}

- (void)didSourceCaptureError:(RTCDesktopCapturer*)capturer {
  NSLog(@"didSourceCaptureError");
}

#endif

@end
