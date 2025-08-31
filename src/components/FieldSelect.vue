<!--
 * @Version    : v1.00
 * @Author     : Wang Chao
 * @Date       : 2025-02-28
 * @desc       : 字段选择组件
-->
<script setup>
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElSelect, ElOption } from 'element-plus';

// 国际化
const { t } = useI18n();

// 组件属性
const props = defineProps({
  // 字段列表
  fields: {
    type: Array,
    default: () => [],
  },
  // 当前选中的字段ID
  modelValue: {
    type: String,
    default: '',
  },
  // 是否禁用
  disabled: {
    type: Boolean,
    default: false,
  },
});

// 组件事件
const emit = defineEmits(['update:modelValue']);

// 当前选中的字段ID
const selectedField = ref(props.modelValue);

// 监听字段ID变化
watch(
  () => props.modelValue,
  (newVal) => {
    selectedField.value = newVal;
  }
);

// 监听选中字段变化
watch(
  () => selectedField.value,
  (newVal) => {
    emit('update:modelValue', newVal);
  }
);
</script>

<template>
  <ElSelect
    v-model="selectedField"
    :disabled="disabled"
    :placeholder="t('placeholder.field')"
    class="field-select"
  >
    <ElOption
      v-for="field in fields"
      :key="field.id"
      :label="field.name"
      :value="field.id"
    />
  </ElSelect>
</template>

<style scoped>
.field-select {
  width: 100%;
}
</style>