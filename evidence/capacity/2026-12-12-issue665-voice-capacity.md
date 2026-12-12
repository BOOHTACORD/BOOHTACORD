# Local voice deployment capacity diagnostic for #665

The isolated Windows Docker Desktop lab used Chromium, one Go API, PostgreSQL
17.6 and LiveKit 1.13.7. The product tree matched the verified #933 merge
`ce043f038e68936cc8afccba11776de6eb0eadf1`. Its source checkout pointed to
`0dad4a1d73a12f0d1f1fd1f549497cca9e0f6c7e`. Only synthetic accounts and
generated microphones were used. All service and browser traffic stayed local.

PostgreSQL independently counted 100 active voice leases across five rooms
of 20. The media window lasted 30,051 ms. The five microphone senders and
all 94 unaffected listeners had advancing RTP counters. The selected
listener replaced its transport and recovered audio in 5,951 ms. During
the same window, the five room pairs posted five TEXT and five DM messages.
The receivers independently read each message exactly once.

The 20-CPU Docker VM had about 62.7 GiB of RAM. Each sampled service was
limited to 2 CPUs and 1 GiB. Three samples during the window recorded peak
Docker CPU percent of 74.83 for API, 189.61 for PostgreSQL and 43.06 for
LiveKit. That scale counts one fully used CPU as 100%. Peak observed
container memory was 74.9, 415.2 and 226.1 MiB respectively. Owned container,
image, volume and network counts were zero after teardown.

The first run stopped after 63 joins. The second returned HTTP 429 before
voice admission for actor 32. The successful run honored server Retry-After
pauses of 2, 17 and 16 seconds. Login limits were kept in force.

Install locked Web packages in the driver and clean product checkouts. Run
`python -m tools.load.voice_deployment.run --source <clean-checkout> --actors 100 --with-reconnect`.
Physical audio and latency p95, overload and recovery under pressure, and
deployed release acceptance require separate evidence.
