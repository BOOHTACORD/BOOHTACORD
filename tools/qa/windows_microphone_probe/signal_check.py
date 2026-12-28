"""Accept aggregate measurements from the controlled two-tone lab only."""

import math


_COUNTERS = {'rate', 'blocks', 'before', 'after', 'nonzero', 'invalid', 'excess', 'fixture_hz'}


def validate_window(data, previous):
    rows = data.get('meters')
    gain = data.get('gain')
    if type(gain) not in (int, float) or gain not in (0, 100):
        raise RuntimeError('Invalid manual gain')
    if not isinstance(rows, list) or len(rows) != 3:
        raise RuntimeError('Expected three microphones')
    for index, row in enumerate(rows):
        if not isinstance(row, dict) or set(row) != _COUNTERS | {'rms'}:
            raise RuntimeError('Unexpected microphone fields')
        if any(type(row[k]) is not int or row[k] < 0 for k in _COUNTERS):
            raise RuntimeError('Invalid microphone counter')
        rms = row['rms']
        if (row['rate'] not in (16000, 48000) or not 100 <= row['blocks'] <= 1000
                or row['invalid'] or row['excess'] or row['nonzero'] > row['blocks']
                or not all(5 <= row[k] <= 1000 for k in ('before', 'after'))
                or type(rms) not in (float, int) or not 0 <= rms <= 32768 or not math.isfinite(rms)
                or (rms == 0) != (row['nonzero'] == 0)
                or (row['nonzero'] == 0) != (index == 0 and gain == 0)):
            raise RuntimeError('Invalid microphone statistics')
    if rows[0]['fixture_hz'] or {r['fixture_hz'] for r in rows[1:]} != {440, 660}:
        raise RuntimeError('Expected two distinct remote fixture tones')
    if previous and previous['meters'][1]['fixture_hz'] != rows[1]['fixture_hz']:
        raise RuntimeError('Remote fixture order changed')
    return dict(gain=gain, meters=rows)
