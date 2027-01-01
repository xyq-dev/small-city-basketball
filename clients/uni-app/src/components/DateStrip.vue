<script setup lang="ts">
import { computed } from 'vue';
import { days } from '../lib/model';
const props = defineProps<{
  rows: { startsAt: string }[];
  today?: string;
  selected: string;
  all?: boolean;
}>();
const emit = defineEmits<{ choose: [key: string] }>();
const dates = computed(() =>
  days(props.rows, props.today ? Date.parse(props.today + 'T00:00:00+08:00') : Date.now()),
);
const target = computed(() => {
  const i = dates.value.findIndex((d) => d.key === props.selected);
  return 'd' + (dates.value[Math.max(0, i - 2)]?.key || '');
});
</script>
<template>
  <view v-if="dates.length" class="flex dates">
    <scroll-view class="grow rail" scroll-x :show-scrollbar="false" :scroll-into-view="target">
      <view class="strip"
        ><button
          v-for="d in dates"
          :key="d.key"
          :id="'d' + d.key"
          :aria-label="d.key"
          class="date"
          :class="{ chosen: d.key === selected }"
          @tap="emit('choose', d.key)"
        >
          <view>{{ d.weekday }}</view
          ><view>{{ d.label }}</view>
        </button></view
      >
    </scroll-view>
    <button v-if="all" class="all center" :class="{ chosen: !selected }" @tap="emit('choose', '')">
      <image class="ico" src="/static/calendar.svg" mode="aspectFit" /> 全部
    </button>
  </view>
</template>
<style scoped>
.dates {
  color: #3a4b62;
  background: #f2f6fc;
  border-radius: 8px;
}
.rail {
  width: 0;
  white-space: nowrap;
}
.strip {
  display: flex;
  width: 100%;
}
.date {
  flex: 0 0 20%;
  height: 44px;
  font-size: 13px;
  font-weight: 650;
}
.all {
  font-size: 14px;
  gap: 4px;
  padding: 0 6px;
  height: 44px;
}
.chosen {
  border-radius: 8px;
  background: linear-gradient(130deg, #ff801c, #f95900);
  color: white;
}
</style>
