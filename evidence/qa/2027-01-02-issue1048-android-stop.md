# Остановка демонстрации на Android · #1048

Проверено 02.01.2027, PR #1073, ff24c28babbfd2ad2d597f11cec4aff9f5799813. Все 3744 файла архива clients/flutter и contracts побайтно совпали с git archive после сборки. Изолированная QA-копия, debug 1.0.69+105, Flutter 3.47.7, AVD Android 15/API 35 «Android SDK built for x86_64», профиль Pixel 7. Независимый приёмник Chromium headless с LiveKit JS SDK, локальный LiveKit Server v1.13.7 на loopback.

## С подменой отказов

Из clients/flutter запущено `flutter test --no-pub --reporter expanded test/screen_scope/stop_failure_test.dart test/screen_scope/stop_retry_widget_test.dart`. PASS 5/5, в том числе отказ остановки фоновой службы через Android-адаптер, остановка трека, снятие публикации, одновременные запросы и повтор через элемент управления. Эти отказы в Android намеренно не вызывались.

## Эмулятор и второй клиент

Временный entrypoint вызывает штатный ScreenShareController с NativeScreenShareDriver. Сначала публикуется изменяющаяся цветовая таблица. Android разрешён показ одного приложения BOOHTACORD. Реального звука, экрана хоста и пользовательских данных нет. Приёмник независимо проверяет декодированные цвета в HTML video, события подписки, активные публикации и новые кадры. Остановка вызвана двумя параллельными stopScreenShare(). В обоих запусках контроллер вернулся в idle без ошибки, активного трека и публикаций.

| Наблюдение | Первый полный прогон | Независимый повтор |
| --- | --- | --- |
| Цветные кадры / смены цвета у приёмника | 28 / 27 | 7 / 5 |
| IsolateHolderService foreground, активное уведомление flutter_background, проекция во время показа | да / да / да | да / да / да |
| Те же три признака через 2 секунды и повторно через 10 секунд | нет / нет / нет | нет / нет / нет |
| Экземпляр приложения жив, соединения сохранены | да | да |
| Отписка и снятие публикации, видеодорожек на элементе после остановки | оба события, 0 | оба события, 0 |
| Новые кадры за 6 секунд после стабилизации 1,8 с | 0 | 0 |

Команды из временной QA-копии, предварительно собранной из git archive. Обозначение `<AVD>` относится только к выделенному эмулятору.

```text
cd clients/flutter
flutter pub get --offline --enforce-lockfile
flutter build apk --target-platform android-x64 --debug --no-pub -t integration_test/qa1048.dart
cd ../..
adb -s <AVD> install -r clients/flutter/build/app/outputs/flutter-apk/app-debug.apk
adb -s <AVD> shell pm grant ru.boohtacord.app android.permission.POST_NOTIFICATIONS
node .out/receiver.cjs
adb -s <AVD> shell dumpsys activity services ru.boohtacord.app
adb -s <AVD> shell dumpsys notification
adb -s <AVD> shell dumpsys media_projection
adb -s <AVD> shell run-as ru.boohtacord.app touch cache/qa1048.stop
pwsh -File .out/repeat1048.ps1
```

Контрольный повтор использовал тот же APK, новый процесс, новую локальную комнату и новый независимый Chromium. Пробная версия фикстуры показала статичный цвет при создании Android второй Activity и не прошла проверку движения. Временный entrypoint исправлен только для отрисовки синтетического содержимого во второй Activity, оба полных прогона после этого прошли. Проверялись активное уведомление Android через NotificationManager и отсутствие новых кадров через SDK. Визуальный просмотр шторки, полноценный Web UI, физические устройства, release APK и production не проверялись. Временные файлы не входят в PR.
