package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"io"
	"net/http"
	"sync"
	"time"

	"github.com/coder/websocket"
)

func dialMany(input command) []result {
	if len(input.Cookies) > 600 {
		return nil
	}
	results := make([]result, len(input.Cookies))
	opened := make([]*peer, len(results))
	semaphore := make(chan struct{}, 20)
	var done sync.WaitGroup
	for index, cookie := range input.Cookies {
		done.Add(1)
		semaphore <- struct{}{}
		go func(index int, cookie string) {
			defer done.Done()
			defer func() { <-semaphore }()
			opened[index], results[index] = dial(cookie, input)
		}(index, cookie)
	}
	done.Wait()
	for index, p := range opened {
		results[index].ID = -1
		if p != nil {
			results[index].ID = len(peers)
			peers = append(peers, p)
		}
	}
	return results
}

func dial(cookie string, input command) (*peer, result) {
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	origin := input.Origin
	if origin == "" {
		origin = "https://localhost:4810"
	}
	headers := http.Header{"Cookie": {cookie}, "Origin": {origin}}
	path := "wss://localhost:4810/api/v1/realtime"
	if input.Roster {
		path += "?capabilities=voice_roster_v2"
	}
	transport := &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: true}}
	defer transport.CloseIdleConnections()
	connection, response, err := websocket.Dial(ctx, path, &websocket.DialOptions{
		HTTPHeader: headers, HTTPClient: &http.Client{Transport: transport},
	})
	r := result{ID: -1}
	if response != nil {
		r.Status = response.StatusCode
		r.Cookie = response.Header.Get("Set-Cookie") != ""
		r.Retry = response.Header.Get("Retry-After")
		r.Cache = response.Header.Get("Cache-Control")
		if err != nil && response.Body != nil {
			body, _ := io.ReadAll(io.LimitReader(response.Body, 65536))
			_ = response.Body.Close()
			var value struct {
				Error struct {
					Code string `json:"code"`
				} `json:"error"`
			}
			if json.Unmarshal(body, &value) == nil {
				switch value.Error.Code {
				case "REALTIME_LIMITED", "UNAUTHENTICATED", "REALTIME_UNAVAILABLE":
					r.Code = value.Error.Code
				default:
					r.Code = "OTHER"
				}
			}
		}
	}
	if err != nil {
		return nil, r
	}
	p := &peer{conn: connection, kinds: map[string]int{}}
	connection.SetReadLimit(1 << 20)
	go p.read()
	return p, r
}
