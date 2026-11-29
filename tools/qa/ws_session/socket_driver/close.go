package main

import "sync"

func closePeers(input command, all bool) {
	ids := input.IDs
	if all {
		ids = nil
		for index := range peers {
			ids = append(ids, index)
		}
	}
	semaphore := make(chan struct{}, 20)
	var done sync.WaitGroup
	for _, index := range ids {
		if index < 0 || index >= len(peers) {
			continue
		}
		p := peers[index]
		done.Add(1)
		semaphore <- struct{}{}
		go func() {
			defer done.Done()
			defer func() { <-semaphore }()
			if input.Abort {
				_ = p.conn.CloseNow()
			} else {
				_ = p.conn.Close(1000, "qa")
			}
		}()
	}
	done.Wait()
}
