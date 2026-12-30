// Package osm talks to the public OpenStreetMap services: Nominatim to turn
// a place name into an area, and Overpass to list what is mapped inside it.
package osm

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	DefaultNominatim = "https://nominatim.openstreetmap.org"
	DefaultOverpass  = "https://overpass-api.de/api/interpreter"
	DefaultUserAgent = "mapleads/0.1 (+https://github.com/Ramoniswack/mapleads)"
)

// Client waits between requests so that it stays inside the usage policy of
// the public servers (Nominatim allows one request per second), retries when
// Overpass is busy, and keeps answers on disk so a repeat run costs the
// servers nothing.
type Client struct {
	HTTP         *http.Client
	UserAgent    string
	NominatimURL string
	OverpassURL  string
	Gap          time.Duration
	Retries      int
	Backoff      time.Duration
	CacheDir     string // empty disables the cache
	CacheTTL     time.Duration

	mu   sync.Mutex
	last time.Time
}

func New() *Client {
	c := &Client{
		HTTP:         &http.Client{Timeout: 3 * time.Minute},
		UserAgent:    DefaultUserAgent,
		NominatimURL: DefaultNominatim,
		OverpassURL:  DefaultOverpass,
		Gap:          time.Second,
		Retries:      3,
		Backoff:      5 * time.Second,
		CacheTTL:     24 * time.Hour,
	}
	if dir, err := os.UserCacheDir(); err == nil {
		c.CacheDir = filepath.Join(dir, "mapleads")
	}
	return c
}

func (c *Client) wait(ctx context.Context) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if d := c.Gap - time.Since(c.last); d > 0 {
		if err := sleep(ctx, d); err != nil {
			return err
		}
	}
	c.last = time.Now()
	return nil
}

func sleep(ctx context.Context, d time.Duration) error {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-t.C:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (c *Client) get(ctx context.Context, u string) ([]byte, error) {
	return c.fetch(ctx, http.MethodGet, u, "")
}

func (c *Client) postForm(ctx context.Context, u string, form url.Values) ([]byte, error) {
	return c.fetch(ctx, http.MethodPost, u, form.Encode())
}

func (c *Client) fetch(ctx context.Context, method, u, body string) ([]byte, error) {
	key := cacheKey(method, u, body)
	if b, ok := c.cached(key); ok {
		return b, nil
	}
	var err error
	for attempt := 0; ; attempt++ {
		var b []byte
		b, err = c.do(ctx, method, u, body)
		if err == nil {
			c.store(key, b)
			return b, nil
		}
		if attempt >= c.Retries || !retryable(err) {
			return nil, err
		}
		if err := sleep(ctx, c.Backoff<<attempt); err != nil {
			return nil, err
		}
	}
}

func (c *Client) do(ctx context.Context, method, u, body string) ([]byte, error) {
	if err := c.wait(ctx); err != nil {
		return nil, err
	}
	var rd io.Reader
	if body != "" {
		rd = strings.NewReader(body)
	}
	req, err := http.NewRequestWithContext(ctx, method, u, rd)
	if err != nil {
		return nil, err
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	req.Header.Set("User-Agent", c.UserAgent)
	req.Header.Set("Accept", "application/json")
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, &StatusError{Code: resp.StatusCode, URL: req.URL.Host, Body: snippet(b)}
	}
	return b, nil
}

// retryable is true for the answers a busy Overpass server gives: too many
// requests, and gateway timeouts while it queues the query.
func retryable(err error) bool {
	var se *StatusError
	if errors.As(err, &se) {
		return se.Code == http.StatusTooManyRequests || se.Code == http.StatusGatewayTimeout ||
			se.Code == http.StatusBadGateway || se.Code == http.StatusServiceUnavailable
	}
	return false
}

func cacheKey(method, u, body string) string {
	h := sha256.Sum256([]byte(method + "\n" + u + "\n" + body))
	return hex.EncodeToString(h[:16])
}

func (c *Client) cached(key string) ([]byte, bool) {
	if c.CacheDir == "" {
		return nil, false
	}
	p := filepath.Join(c.CacheDir, key+".json")
	info, err := os.Stat(p)
	if err != nil || time.Since(info.ModTime()) > c.CacheTTL {
		return nil, false
	}
	b, err := os.ReadFile(p)
	return b, err == nil
}

// store is best effort: a read-only cache folder only costs a refetch.
func (c *Client) store(key string, b []byte) {
	if c.CacheDir == "" {
		return
	}
	if os.MkdirAll(c.CacheDir, 0o755) != nil {
		return
	}
	tmp, err := os.CreateTemp(c.CacheDir, key+"-*")
	if err != nil {
		return
	}
	_, werr := tmp.Write(b)
	cerr := tmp.Close()
	if werr != nil || cerr != nil || os.Rename(tmp.Name(), filepath.Join(c.CacheDir, key+".json")) != nil {
		os.Remove(tmp.Name())
	}
}

type StatusError struct {
	Code int
	URL  string
	Body string
}

func (e *StatusError) Error() string {
	if e.Body == "" {
		return fmt.Sprintf("%s answered %d", e.URL, e.Code)
	}
	return fmt.Sprintf("%s answered %d: %s", e.URL, e.Code, e.Body)
}

func snippet(b []byte) string {
	s := strings.Join(strings.Fields(string(b)), " ")
	if len(s) > 160 {
		s = s[:160] + "…"
	}
	return s
}
