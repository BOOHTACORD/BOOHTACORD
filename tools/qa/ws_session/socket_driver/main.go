package main

import (
	"bufio"
	"encoding/json"
	"os"
	"sync"

	"github.com/coder/websocket"
)

type command struct {
	Op      string   `json:"op"`
	Cookies []string `json:"cookies"`
	IDs     []int    `json:"ids"`
	Roster  bool     `json:"roster"`
	Abort   bool     `json:"abort"`
	Origin  string   `json:"origin"`
}
type result struct {
	ID     int    `json:"id"`
	Status int    `json:"status"`
	Code   string `json:"code,omitempty"`
	Retry  string `json:"retry,omitempty"`
	Cookie bool   `json:"cookie"`
	Cache  string `json:"cache,omitempty"`
}
type sample struct {
	Unavailable  bool `json:"unavailable"`
	Participants int  `json:"participants"`
}
type peer struct {
	conn          *websocket.Conn
	mutex         sync.Mutex
	ready, closed bool
	closeCode     int
	kinds         map[string]int
	samples       []sample
}

var peers []*peer

func main() {
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 65536), 1<<20)
	writer := json.NewEncoder(os.Stdout)
	defer closePeers(command{Abort: true}, true)
	for scanner.Scan() {
		var input command
		if json.Unmarshal(scanner.Bytes(), &input) != nil {
			_ = writer.Encode(map[string]string{"error": "invalid_command"})
			continue
		}
		switch input.Op {
		case "dial":
			_ = writer.Encode(dialMany(input))
		case "snapshot":
			_ = writer.Encode(snapshots(input.IDs))
		case "close":
			closePeers(input, false)
			_ = writer.Encode(map[string]bool{"closed": true})
		case "reset":
			closePeers(input, true)
			peers = nil
			_ = writer.Encode(map[string]bool{"reset": true})
		case "exit":
			return
		default:
			_ = writer.Encode(map[string]string{"error": "unknown_command"})
		}
	}
}
