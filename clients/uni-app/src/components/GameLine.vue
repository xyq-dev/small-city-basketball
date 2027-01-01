<script setup lang="ts">
import { isLive, mask, dayOf, short, status, timeOf, type Game } from '../lib/model';
defineProps<{ game: Game; selected?: boolean; dated?: boolean }>();
defineEmits(['choose']);
</script>
<template>
  <button class="line" :class="{ 'selected-row': selected }" @tap="$emit('choose')">
    <view class="tip"
      ><view v-if="dated" class="small">{{ short(dayOf(game)) }}</view
      >{{ timeOf(game)
      }}<view v-if="game.officialOrder" class="small">第{{ game.officialOrder }}场</view></view
    >
    <text class="pair">{{ game.home.teamName }}</text
    ><text class="score" :class="{ muted: !game.score }">{{ mask(game) }}</text
    ><text class="pair">{{ game.away.teamName }}</text>
    <view class="small" :class="{ 'text-live': isLive(game) }"
      ><view v-if="game.groupKey">{{ game.groupKey }}组</view>{{ status(game) }}</view
    >
  </button>
</template>
