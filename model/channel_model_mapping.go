package model

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/reasoning"
)

// ResolveChannelModelMapping follows a channel's model aliases to the model sent upstream.
func ResolveChannelModelMapping(mapping, modelName string) (string, error) {
	if mapping == "" || mapping == "{}" {
		return modelName, nil
	}
	var aliases map[string]string
	if err := common.UnmarshalJsonStr(mapping, &aliases); err != nil {
		return "", errors.New("unmarshal_model_mapping_failed")
	}

	current := modelName
	visited := map[string]bool{current: true}
	for {
		target := aliases[current]
		if target == "" {
			target = aliases[reasoning.BaseModelName(current)]
		}
		if target == "" || target == current {
			return current, nil
		}
		if visited[target] {
			return "", errors.New("model_mapping_contains_cycle")
		}
		visited[target] = true
		current = target
	}
}
