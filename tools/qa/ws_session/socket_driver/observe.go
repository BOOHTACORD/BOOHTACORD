package main

import (
	"context"
	"encoding/json"

	"github.com/coder/websocket"
)

func (p *peer) read() {
	for {
		_, raw, err := p.conn.Read(context.Background())
		if err != nil {
			p.mutex.Lock()
			p.closed = true
			p.closeCode = int(websocket.CloseStatus(err))
			p.mutex.Unlock()
			return
		}
		p.observe(raw)
	}
}

func (p *peer) observe(raw []byte) {
	var event struct {
		Kind    string `json:"kind"`
		Payload struct {
			Channels []struct {
				Participants []json.RawMessage `json:"participants"`
			} `json:"channels"`
		} `json:"payload"`
	}
	if json.Unmarshal(raw, &event) != nil {
		return
	}
	key := "other"
	switch event.Kind {
	case "connection.ready", "voice.roster.snapshot", "voice.roster.snapshot.v2", "voice.roster.unavailable", "voice.roster.unavailable.v2":
		key = event.Kind
	}
	p.mutex.Lock()
	defer p.mutex.Unlock()
	p.kinds[key]++
	if key == "connection.ready" {
		p.ready = true
	}
	if len(p.samples) >= 100 {
		return
	}
	switch key {
	case "voice.roster.snapshot", "voice.roster.snapshot.v2":
		count := 0
		for _, channel := range event.Payload.Channels {
			count += len(channel.Participants)
		}
		p.samples = append(p.samples, sample{Participants: count})
	case "voice.roster.unavailable", "voice.roster.unavailable.v2":
		p.samples = append(p.samples, sample{Unavailable: true})
	}
}

func snapshots(ids []int) []map[string]any {
	if len(ids) == 0 {
		for index := range peers {
			ids = append(ids, index)
		}
	}
	rows := make([]map[string]any, 0, len(ids))
	for _, index := range ids {
		if index < 0 || index >= len(peers) {
			continue
		}
		p := peers[index]
		p.mutex.Lock()
		kinds := map[string]int{}
		for k, v := range p.kinds {
			kinds[k] = v
		}
		samples := append([]sample{}, p.samples...)
		rows = append(rows, map[string]any{"id": index, "ready": p.ready, "closed": p.closed, "close_code": p.closeCode, "kinds": kinds, "samples": samples})
		p.mutex.Unlock()
	}
	return rows
}
