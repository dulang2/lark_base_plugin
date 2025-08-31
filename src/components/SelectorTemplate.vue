<!--
 * @Version    : v1.00
 * @Author     : itchaox
 * @Date       : 2025-01-27 15:30
 * @LastAuthor : Wang Chao
 * @LastTime   : 2025-01-27 15:30
 * @desc       : 选择器模板组件 - 提供Table/View/Field三级选择器的模板参考
-->
<script setup>
  import { bitable } from '@lark-base-open/js-sdk';
  import { useI18n } from 'vue-i18n';
  
  const { t } = useI18n();
  
  // 常量：字段类型 - 文本
  const TEXT_FIELD_TYPE = 1;
  
  // 数据状态
  const databaseList = ref([]);
  const databaseId = ref('');
  const viewList = ref([]);
  const viewId = ref('');
  const fieldList = ref([]);
  const fieldId = ref('');
  
  const base = bitable.base;
  
  // 切换数据表时的处理逻辑
  async function databaseChange() {
    try {
      if (!databaseId.value) return;
      const table = await base.getTable(databaseId.value);
      viewList.value = await table.getViewMetaList();
      viewId.value = viewList.value[0]?.id || '';
    } catch (error) {
      console.error('[databaseChange] error:', error);
    }
  }
  
  // 监听视图变化，获取字段列表
  watch(viewId, async (newValue) => {
    try {
      if (!newValue || !databaseId.value) return;
      const table = await base.getTable(databaseId.value);
      const view = await table.getViewById(newValue);
      const fieldMetaList = await view.getFieldMetaList();
      
      // 只展示文本相关字段
      fieldList.value = fieldMetaList.filter((item) => item.type === TEXT_FIELD_TYPE);
    } catch (error) {
      console.error('[viewId watch] error:', error);
    }
  });
  
  // 初始化数据
  onMounted(async () => {
    try {
      databaseList.value = await base.getTableMetaList();
      
      // 获取当前选择的上下文
      const selection = await base.getSelection();
      if (selection.tableId) {
        databaseId.value = selection.tableId;
        await databaseChange();
        
        if (selection.viewId) {
          viewId.value = selection.viewId;
        }
      }
    } catch (error) {
      console.error('[onMounted] error:', error);
    }
  });
</script>

<template>
  <div class="selector-template">
    <!-- Table 选择器 -->
    <div class="label">
      <div class="text">{{ $t('label.base') }}</div>
      <el-select
        v-model="databaseId"
        :placeholder="$t('placeholder.base')"
        @change="databaseChange"
        popper-class="selectStyle"
      >
        <el-option
          v-for="item in databaseList"
          :key="item.id"
          :label="item.name"
          :value="item.id"
        />
      </el-select>
    </div>

    <!-- View 选择器 -->
    <div class="label">
      <div class="text">{{ $t('label.view') }}</div>
      <el-select
        v-model="viewId"
        :placeholder="$t('placeholder.view')"
        popper-class="selectStyle"
      >
        <el-option
          v-for="item in viewList"
          :key="item.id"
          :label="item.name"
          :value="item.id"
        />
      </el-select>
    </div>
    
    <!-- Field 选择器 -->
    <div class="label">
      <div class="text">{{ $t('label.field') }}</div>
      <el-select
        v-model="fieldId"
        :placeholder="$t('placeholder.field')"
        popper-class="selectStyle"
      >
        <el-option
          v-for="item in fieldList"
          :key="item.id"
          :label="item.name"
          :value="item.id"
        />
      </el-select>
    </div>
  </div>
</template>

<style scoped>
  .selector-template {
    padding: 16px;
  }
  
  .label {
    display: flex;
    align-items: center;
    margin-bottom: 20px;

    .text {
      width: 70px;
      margin-right: 10px;
      white-space: nowrap;
      font-size: 14px;
    }

    :deep(.el-radio-button__original-radio:checked + .el-radio-button__inner) {
      color: #fff;
      background-color: #0442d2;
      border-color: #0442d2;
      box-shadow: 1px 0 0 0 #0442d2;
    }

    :deep(.el-radio-button__inner) {
      font-weight: 300;
    }

    :deep(.el-radio-button__inner:hover) {
      color: #0442d2;
    }

    :deep(.el-input__inner) {
      font-weight: 300;
    }
  }
</style>