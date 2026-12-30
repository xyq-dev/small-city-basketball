<script setup lang="ts">
import { computed, ref, shallowRef, onMounted } from 'vue';
import { api } from '../lib/api';
import type { Area, Region } from '../lib/model';
const props = defineProps<{ area?: Area }>();
const emit = defineEmits<{ choose: [area: Area]; close: [] }>();
const list = shallowRef<Region[]>([]),
  version = ref(''),
  query = ref(''),
  town = ref(''),
  error = ref('');
const chosen = ref<Region>();
const found = computed(() => {
  const q = query.value.trim();
  const index = new Map(list.value.map((n) => [n.id, n]));
  return list.value
    .filter((n) => (q ? n.name.includes(q) : n.parentId === null))
    .slice(0, 40)
    .map((n) => {
      const parent = index.get(n.parentId || '');
      return {
        ...n,
        path: [index.get(parent?.parentId || '')?.name, parent?.name, n.name]
          .filter(Boolean)
          .join(' / '),
      };
    });
});
async function load() {
  error.value = '';
  try {
    const data = await api.regions();
    list.value = data.regions;
    version.value = data.catalogVersion;
    if (props.area?.catalogVersion === version.value) {
      chosen.value = list.value.find((n) => n.id === props.area?.regionId);
      town.value = props.area.town;
    }
  } catch {
    error.value = '地区目录读取失败，点击重试';
  }
}
function apply() {
  const n = chosen.value;
  if (n)
    emit('choose', {
      label: n.name,
      regionId: n.id,
      level: n.level,
      catalogVersion: version.value,
      town: n.level === 'COUNTY' ? town.value.trim() : '',
    });
}
onMounted(load);
</script>
<template>
  <view class="overlay" @tap.self="emit('close')"
    ><view class="sheet">
      <view class="title">选择地区<button class="link" @tap="emit('close')">关闭</button></view>
      <input v-model="query" placeholder="输入省、市或区县名" maxlength="30" />
      <scroll-view scroll-y class="regions">
        <button v-if="error" class="link" @tap="load">{{ error }}</button>
        <view v-else-if="!list.length" class="section">正在读取…</view>
        <view v-else-if="!found.length" class="section">没有匹配地区</view>
        <button
          v-for="n in found"
          :key="n.id"
          class="line"
          :class="{ link: chosen?.id === n.id }"
          @tap="
            chosen = n;
            town = '';
          "
        >
          {{ n.path }}
        </button>
      </scroll-view>
      <input
        v-if="chosen?.level === 'COUNTY'"
        v-model="town"
        placeholder="镇街关键词（可选）"
        maxlength="20"
      />
      <button v-if="chosen" class="cta" @tap="apply">
        查看{{ chosen.name }}{{ town ? ' · ' + town : '' }}赛事
      </button>
    </view></view
  >
</template>
<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 12;
  background: rgba(5, 22, 44, 0.45);
  display: flex;
  align-items: flex-end;
}
.sheet {
  width: 100%;
  max-width: 600px;
  margin: auto auto 0;
  padding: 10px 18px calc(20px + env(safe-area-inset-bottom));
  border-radius: 20px 20px 0 0;
  background: #fff;
}
.regions {
  height: 40vh;
}
.sheet input {
  background: #f0f4f9;
  color: #112946;
  padding: 0 10px;
  height: 44px;
  margin: 8px 0;
  border-radius: 10px;
}
</style>
