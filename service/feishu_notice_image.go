package service

import (
	"context"
	"crypto/sha256"
	"fmt"
	"path"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/pkg/cachex"
	"github.com/QuantumNous/new-api/web"
	"github.com/samber/hot"
	"golang.org/x/sync/singleflight"
)

const feishuNoticeImageTTL = 7 * 24 * time.Hour

var feishuNoticeImageCache = sync.OnceValue(func() *cachex.HybridCache[string] {
	return cachex.NewHybridCache(cachex.HybridCacheConfig[string]{
		Namespace:    "feishu:notice:image:v1",
		Redis:        common.RDB,
		RedisEnabled: func() bool { return common.RedisEnabled && common.RDB != nil },
		RedisCodec:   cachex.StringCodec{},
		Memory: func() *hot.HotCache[string, string] {
			return hot.NewHotCache[string, string](hot.LRU, 1024).WithTTL(feishuNoticeImageTTL).WithJanitor().Build()
		},
	})
})

var feishuNoticeImageFlights singleflight.Group

// Each notice tracks only the embedded images it reused. A rejected card can
// bypass those values without evicting keys already replaced by another sender.
type feishuNoticeImages struct {
	companyID        int
	appID            string
	cached           map[string]string
	rejected         map[string]string
	cacheUnavailable bool
}

type feishuNoticeImageResult struct {
	key              string
	cached           bool
	cacheUnavailable bool
}

func (images *feishuNoticeImages) imageKey(ctx context.Context, token, filename string) (string, error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	data, err := web.NoticeImages.ReadFile(filename)
	if err != nil {
		return "", fmt.Errorf("read notice image: %w", err)
	}
	cacheKey := fmt.Sprintf("%d:%s:%x", images.companyID, images.appID, sha256.Sum256(data))
	rejected := images.rejected[cacheKey]
	skipCache := images.cacheUnavailable
	// Keep a failed upload using an old token separate from a refreshed attempt.
	flightKey := cacheKey + ":" + common.HmacSha256(rejected, token)
	result := feishuNoticeImageFlights.DoChan(flightKey, func() (any, error) {
		cache := feishuNoticeImageCache()
		if !skipCache {
			key, found, err := cache.Get(cacheKey)
			if err == nil && found && key != "" && key != rejected {
				return feishuNoticeImageResult{key: key, cached: true}, nil
			}
			skipCache = err != nil
		}
		// The uploader has its own HTTP timeouts and retry limit. One caller
		// cancelling must not cancel the shared upload for other senders.
		key, err := uploadFeishuNotificationImage(context.WithoutCancel(ctx), token, notificationImageUpload{
			Filename: path.Base(filename), Data: data,
		})
		if err != nil {
			return nil, err
		}
		if !skipCache {
			skipCache = cache.SetWithTTL(cacheKey, key, feishuNoticeImageTTL) != nil
		}
		return feishuNoticeImageResult{key: key, cacheUnavailable: skipCache}, nil
	})
	select {
	case <-ctx.Done():
		return "", ctx.Err()
	case res := <-result:
		if res.Err != nil {
			return "", res.Err
		}
		image := res.Val.(feishuNoticeImageResult)
		if image.cached {
			images.cached[cacheKey] = image.key
		}
		images.cacheUnavailable = image.cacheUnavailable
		return image.key, nil
	}
}
