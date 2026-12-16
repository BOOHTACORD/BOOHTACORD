function delivery(before, after) {
  const seconds=(after.clock-before.clock)/1000;
  const frames=after.decoded-before.decoded,packets=after.packets-before.packets;
  const received=seconds>0&&before.generation>0&&before.generation===after.generation&&
    before.connected&&after.connected&&after.width>0&&after.height>0&&frames>0&&packets>0;
  return {status:received?'PASS':'FAIL',seconds,frames_decoded:frames,packets_received:packets,
    fps:received?frames/seconds:0,width:after.width,height:after.height,
    video_element_total_frames:after.total-before.total,
    video_element_dropped_frames:after.dropped-before.dropped};
}
module.exports={delivery};
