package operation_setting

import "github.com/QuantumNous/new-api/setting/config"

const (
	ChannelRoutingOff = "off"
	// ChannelRoutingObserve logs the channel the performance routing would
	// pick without changing the selection.
	ChannelRoutingObserve = "observe"
	ChannelRoutingOn      = "on"
)

type ChannelRoutingSetting struct {
	Mode string `json:"mode"`
}

var channelRoutingSetting = ChannelRoutingSetting{Mode: ChannelRoutingOff}

func init() {
	config.GlobalConfig.Register("channel_routing_setting", &channelRoutingSetting)
}

func GetChannelRoutingSetting() *ChannelRoutingSetting {
	return &channelRoutingSetting
}
