# #666 M1 · 1080p60 presentation thresholds

On 2027-01-01 the owner approved three five-minute repeats per 1080p60 case
on a wired network, each following 30 seconds of warmup. Each repeat must
average at least 59 presented FPS, with p5 at least 55 FPS, p95 end-to-end
latency at most 250 ms and no freeze longer than 500 ms. Other profiles are
outside this decision. The decision does not establish a hardware result.

Run `python -m tools.qa.macos_sender.presentation measurements.json` offline
for one direction, source and codec at a time. Supply a JSON array with
`repeat` 1, 2 and 3, `network` set to `wired`, `width` 1920, `height` 1080,
`warmup_seconds` 30, `presented_per_second` (300 consecutive counts of unique
presentations after warmup), `latency_ms` (individual synchronized observations
from that window) and `max_freeze_ms`. Percentiles use nearest rank. Record
measurement coverage, clock calibration, device identity and source revision
with the original run. Missing measurements stay unknown. Decoder counters,
headless callbacks and synthetic inputs cannot establish physical presentation.
