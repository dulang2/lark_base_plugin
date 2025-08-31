<!--
 * @Version    : v1.00
 * @Author     : Extracted by Assistant
 * @Date       : 2025-08-31
 * @desc       : JSON 拆分（独立工具页）。扫描文本列中的 JSON，按 Key 拆分到新列并批量写入。
-->
<script setup>
  // Vue 组合式 API
  import { ref, watch, onMounted, onUnmounted } from 'vue';
  // 飞书多维表 SDK
  import { bitable } from '@lark-base-open/js-sdk';
  // UI 提示
  import { ElMessage } from 'element-plus';
  // 新增：更健壮的 JSON 解析器
  import JSON5 from 'json5';
  // 新增：路由与图标（返回主页 + 刷新）
  import { useRouter } from 'vue-router';
  import { ROUTE_NAME } from '@/router/index.js';
  import { House, Refresh } from '@element-plus/icons-vue';
  // 文本字段类型常量：与飞书多维表字段类型枚举保持一致（1 表示“文本”）
  // 注意：多个页面使用了该常量，请保持一致，避免因魔法数字导致维护困难
  const TEXT_FIELD_TYPE = 1;
  // JSON 扫描与写入相关常量（避免魔法数字）：
  // - JSON_SCAN_LIMIT: 扫描时在当前视图内抽样的最大记录数
  // - BATCH_SIZE: 批量写入时的单批大小，过大可能导致接口超时
  const JSON_SCAN_LIMIT = 200;
  const BATCH_SIZE = 100;
  // 提前定义 base，避免在 onMounted 中因“暂未初始化”而报错
  const base = bitable.base;
  const router = useRouter();
  // 返回首页（统一入口）
  function goHome() {
    try {
      router.push({ name: ROUTE_NAME.HOME });
    } catch (error) {
      console.error('[goHome] error:', error);
    }
  }
  
  // ========= 全局响应式状态（避免魔法变量，集中管理） =========
  // 表与视图
  const databaseList = ref([]); // 所有表元信息
  const tableId = ref('');      // 当前表 id
  const viewId = ref('');       // 当前视图 id
  const viewList = ref([]);     // 当前表的视图列表
  
  // 文本字段 & JSON 拆分相关
  const jsonTextFieldList = ref([]);      // 当前视图下的文本字段列表
  const jsonSourceFieldId = ref('');      // 源文本字段 id
  const jsonSourceFieldName = ref('');    // 源文本字段名称（用于命名新列）
  const jsonCandidateKeys = ref([]);      // 扫描出来的可选 key 列表
  const jsonSelectedKeys = ref([]);       // 用户勾选的 key
  
  // 页面交互状态
  const refreshLoading = ref(false);
  const jsonScanLoading = ref(false);
  const jsonSplitLoading = ref(false);
  
  // ===== 工具函数（JSON 解析与文本提取，容易出错处需健壮处理） =====
  // 宽松 JSON 解析：优先 JSON.parse，失败回退到 JSON5.parse
  function looseJsonParse(input) {
    if (typeof input !== 'string') return null;
    let str = input.trim();
    if (!str) return null;
    try {
      // 去除 BOM 与 Markdown 围栏
      str = str.replace(/^\uFEFF/, '');
      if (/^```/m.test(str)) {
        str = str.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
      }
    } catch (_) {}
    try {
      return JSON.parse(str);
    } catch (_) {
      try { return JSON5.parse(str); } catch (e) {
        console.warn('[looseJsonParse] parse failed:', e);
        return null;
      }
    }
  }
  // 从 IOpenCellValue 结构中提取纯文本，兼容字符串/数组富文本/对象
  function getTextFromCellValue(cellValue) {
    if (cellValue == null) return '';
    if (typeof cellValue === 'string') return cellValue;
    if (Array.isArray(cellValue)) {
      try {
        return cellValue.map(seg => {
          if (!seg) return '';
          const t = seg.text ?? seg.value ?? seg.url ?? '';
          return typeof t === 'string' ? t : String(t ?? '');
        }).join('');
      } catch (err) {
        console.warn('[getTextFromCellValue] join failed:', err);
        try { return String(cellValue); } catch { return ''; }
      }
    }
    if (typeof cellValue === 'object') {
      const t = cellValue.text ?? cellValue.value ?? '';
      return typeof t === 'string' ? t : String(t ?? '');
    }
    try { return String(cellValue); } catch { return ''; }
  }
  
  async function refreshTextFieldList(currentTable, currentView) {
    try {
      const fieldMetaList = await currentView.getFieldMetaList();
      jsonTextFieldList.value = (fieldMetaList || []).filter(f => f?.type === TEXT_FIELD_TYPE);
    } catch (err) {
      console.error('[refreshTextFieldList] error:', err);
    }
  }

  // 刷新上下文（表/视图/字段），保留尽可能多的已选项
  async function refreshContext() {
    refreshLoading.value = true;
    try {
      const prevTableId = tableId.value;
      const prevViewId = viewId.value;
      const prevFieldId = jsonSourceFieldId.value;
  
      // 1) 刷新表列表
      databaseList.value = await base.getTableMetaList();
      if (!databaseList.value?.length) {
        // 空数据防御：清空所有状态
        tableId.value = '';
        viewId.value = '';
        viewList.value = [];
        jsonTextFieldList.value = [];
        jsonSourceFieldId.value = '';
        jsonSourceFieldName.value = '';
        jsonCandidateKeys.value = [];
        jsonSelectedKeys.value = [];
        ElMessage.info('未发现数据表，或无权限访问');
        return;
      }
  
      // 若原表仍存在则沿用，否则选择第一个
      const tableMeta = databaseList.value.find(t => t.id === prevTableId) || databaseList.value[0];
      tableId.value = tableMeta.id;
  
      // 2) 刷新视图列表
      const table = await base.getTable(tableId.value);
      viewList.value = await table.getViewMetaList();
      let viewMeta = viewList.value.find(v => v.id === prevViewId) || viewList.value[0];
      if (!viewMeta) {
        // 该表下无视图，清空字段：
        viewId.value = '';
        jsonTextFieldList.value = [];
        jsonSourceFieldId.value = '';
        jsonSourceFieldName.value = '';
        jsonCandidateKeys.value = [];
        jsonSelectedKeys.value = [];
        ElMessage.info('该表当前无视图');
        return;
      }
      viewId.value = viewMeta.id;
  
      // 3) 刷新字段列表
      const view = await table.getViewById(viewId.value);
      await refreshTextFieldList(table, view);
  
      // 尽量保留之前的字段选择
      const stillExists = jsonTextFieldList.value.some(f => f.id === prevFieldId);
      if (stillExists) {
        jsonSourceFieldId.value = prevFieldId;
        try {
          const fieldMeta = await table.getFieldMetaById(prevFieldId);
          jsonSourceFieldName.value = fieldMeta?.name || '';
        } catch (e) {
          jsonSourceFieldName.value = '';
        }
        // 保留已扫描的 key 选择
      } else {
        // 字段已不存在，清空 key 以避免误写
        jsonSourceFieldId.value = '';
        jsonSourceFieldName.value = '';
        jsonCandidateKeys.value = [];
        jsonSelectedKeys.value = [];
      }
  
      ElMessage.success('上下文已刷新');
    } catch (error) {
      console.error('[refreshContext] error:', error);
      ElMessage.error('刷新失败，请稍后重试');
    } finally {
      refreshLoading.value = false;
    }
  }
  // 切换表：刷新视图列表、清空已选字段与 key
  async function databaseChange() {
    try {
      if (!tableId.value) return;
      const table = await base.getTable(tableId.value);
      viewList.value = await table.getViewMetaList();
      // 默认选择第一个视图
      const firstViewId = viewList.value[0]?.id || '';
      viewId.value = firstViewId;

      // 重置字段与 Key
      jsonSourceFieldId.value = '';
      jsonSourceFieldName.value = '';
      jsonCandidateKeys.value = [];
      jsonSelectedKeys.value = [];

      if (firstViewId) {
        const view = await table.getViewById(firstViewId);
        await refreshTextFieldList(table, view);
      } else {
        jsonTextFieldList.value = [];
      }
    } catch (error) {
      console.error('[databaseChange] error:', error);
    }
  }

  // 监听视图变化：刷新字段列表，重置已选项
  watch(viewId, async (newValue) => {
    try {
      jsonSourceFieldId.value = '';
      jsonSourceFieldName.value = '';
      jsonCandidateKeys.value = [];
      jsonSelectedKeys.value = [];
      if (!newValue || !tableId.value) return;
      const table = await base.getTable(tableId.value);
      const view = await table.getViewById(newValue);
      await refreshTextFieldList(table, view);
    } catch (error) {
      console.error('[watch viewId] error:', error);
    }
  });

  // 监听源字段变化：同步源字段名称，重置候选/已选 Key
  watch(jsonSourceFieldId, async (newId) => {
    try {
      jsonCandidateKeys.value = [];
      jsonSelectedKeys.value = [];
      jsonSourceFieldName.value = '';
      if (!newId || !tableId.value) return;
      const table = await base.getTable(tableId.value);
      const fieldMeta = await table.getFieldMetaById(newId);
      jsonSourceFieldName.value = fieldMeta?.name || '';
    } catch (error) {
      console.error('[watch jsonSourceFieldId] error:', error);
    }
  });

  // 扫描 JSON Key：从当前视图可见记录中抽样 JSON_SCAN_LIMIT 条记录，解析顶层 key
  async function scanJsonKeys() {
    if (!jsonSourceFieldId.value) {
      ElMessage.warning('请先选择源文本列');
      return;
    }
    jsonScanLoading.value = true;
    try {
      const table = await base.getTable(tableId.value);
      const view = await table.getViewById(viewId.value);
      // 读取源字段名称（用于后续命名）
      const srcFieldMeta = await table.getFieldMetaById(jsonSourceFieldId.value);
      jsonSourceFieldName.value = srcFieldMeta?.name || '';

      const visibleRecordIds = await view.getVisibleRecordIdList();
      const sampleIds = visibleRecordIds.slice(0, JSON_SCAN_LIMIT);

      const keySet = new Set();
      for (const rid of sampleIds) {
        try {
          const cellValue = await table.getCellValue(jsonSourceFieldId.value, rid);
          const text = getTextFromCellValue(cellValue);
          const parsed = looseJsonParse(text);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            Object.keys(parsed).forEach(k => keySet.add(k));
          }
        } catch (oneErr) {
          console.warn('[scanJsonKeys] 记录解析失败:', rid, oneErr);
        }
      }

      jsonCandidateKeys.value = Array.from(keySet).sort();
      if (!jsonCandidateKeys.value.length) {
        ElMessage.info('未扫描到可用的 JSON key');
      } else {
        ElMessage.success(`扫描完成，共发现 ${jsonCandidateKeys.value.length} 个 key`);
      }
    } catch (error) {
      console.error('[scanJsonKeys] error:', error);
      ElMessage.error('扫描失败，请稍后重试');
    } finally {
      jsonScanLoading.value = false;
    }
  }

  // 确保文本字段存在：若存在同名文本列则复用，否则创建
  async function ensureTextFieldByName(table, fieldName) {
    try {
      const allMeta = await table.getFieldMetaList();
      const existed = (allMeta || []).find(m => m?.name === fieldName && m?.type === TEXT_FIELD_TYPE);
      if (existed) return existed.id;

      const res = await table.addField({ type: TEXT_FIELD_TYPE, name: fieldName });
      if (typeof res === 'string') return res;
      if (res && typeof res === 'object' && res.id) return res.id;

      const metaList = await table.getFieldMetaList();
      const justCreated = (metaList || []).find(m => m?.name === fieldName && m?.type === TEXT_FIELD_TYPE);
      if (justCreated) return justCreated.id;
      throw new Error('未知的新增字段返回值');
    } catch (error) {
      console.error('[ensureTextFieldByName] error:', error);
      throw error;
    }
  }

  // 将选中 key 拆分到新列并写入值
  async function splitJsonToNewFields() {
    if (!jsonSourceFieldId.value) {
      ElMessage.warning('请先选择源文本列');
      return;
    }
    if (!jsonSelectedKeys.value.length) {
      ElMessage.warning('请至少选择一个要拆分的 key');
      return;
    }

    jsonSplitLoading.value = true;
    try {
      const table = await base.getTable(tableId.value);
      const view = await table.getViewById(viewId.value);

      // 1) 确保目标字段存在（命名：源列名.key）
      const keyToFieldId = {};
      const srcName = jsonSourceFieldName.value || 'JSON';
      for (const key of jsonSelectedKeys.value) {
        const targetName = `${srcName}.${key}`;
        keyToFieldId[key] = await ensureTextFieldByName(table, targetName);
      }

      // 2) 遍历可见记录，分批写入
      const recordIds = await view.getVisibleRecordIdList();
      for (let i = 0; i < recordIds.length; i += BATCH_SIZE) {
        const batchIds = recordIds.slice(i, i + BATCH_SIZE);
        const payload = [];

        for (const rid of batchIds) {
          try {
            const cellValue = await table.getCellValue(jsonSourceFieldId.value, rid);
            const text = getTextFromCellValue(cellValue);
            const parsed = looseJsonParse(text);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;

            const fields = {};
            for (const key of jsonSelectedKeys.value) {
              let v = parsed[key];
              if (v === undefined || v === null) continue;
              if (typeof v === 'number' || typeof v === 'boolean') {
                v = String(v);
              } else if (typeof v === 'object') {
                try { v = JSON.stringify(v); } catch (_) { v = String(v); }
              } else {
                v = String(v);
              }
              const targetFieldId = keyToFieldId[key];
              if (targetFieldId) {
                fields[targetFieldId] = v;
              }
            }
            if (Object.keys(fields).length > 0) {
              payload.push({ recordId: rid, fields });
            }
          } catch (oneErr) {
            console.warn('[splitJsonToNewFields] 记录处理失败:', rid, oneErr);
          }
        }

        if (payload.length > 0) {
          try {
            await table.setRecords(payload);
          } catch (batchErr) {
            console.error('[splitJsonToNewFields] 批量写入失败:', batchErr);
            // 不中断后续批次，继续尽量完成任务
          }
        }
      }

      ElMessage.success('拆分完成');
    } catch (error) {
      console.error('[splitJsonToNewFields] error:', error);
      ElMessage.error('拆分失败，请稍后重试');
    } finally {
      jsonSplitLoading.value = false;
    }
  }

  // ===== 生命周期：初始化表/视图，并绑定当前选择（作为默认值） =====
  let offSelectionChange = null;
  onMounted(async () => {
    try {
      // 初始化表列表
      databaseList.value = await base.getTableMetaList();
      const selection = await base.getSelection();
      tableId.value = selection.tableId || databaseList.value[0]?.id || '';
      await databaseChange();
      if (selection.viewId) {
        viewId.value = selection.viewId; // watch(viewId) 会刷新字段列表
      }
      offSelectionChange = base.onSelectionChange(async (event) => {
        try {
          if (event.tableId && event.tableId !== tableId.value) {
            tableId.value = event.tableId;
            await databaseChange();
          }
          if (event.viewId && event.viewId !== viewId.value) {
            viewId.value = event.viewId; // 触发 watch 刷新字段
          }
        } catch (err) {
          console.error('[onSelectionChange] error:', err);
        }
      });
    } catch (error) {
      console.error('[onMounted] init selection error:', error);
    }
  });
  
  onUnmounted(() => {
    try { if (typeof offSelectionChange === 'function') offSelectionChange(); } catch (error) { console.error('[onUnmounted] offSelectionChange error:', error); }
  });

</script>

<template>
  <div class="json-split-page">
    <div class="markdown-section json-split-section">
      <div class="section-header">
        <div class="header-left">
          <!-- 返回主页：图标按钮，避免占用过多空间 -->
          <el-tooltip content="返回主页" placement="bottom">
            <el-button :icon="House" circle @click="goHome" />
          </el-tooltip>
          <div class="section-title">JSON 拆分</div>
        </div>
        <!-- 新增：右侧刷新按钮（改为图标，替换文字） -->
        <div class="header-right">
          <el-tooltip content="刷新上下文" placement="bottom">
            <el-button :loading="refreshLoading" :icon="Refresh" circle @click="refreshContext" />
          </el-tooltip>
        </div>
      </div>
      <div class="section-body">
        <el-form label-width="110px" class="json-form">
          <!-- 表 / 视图 选择器：从模板搬运并与当前页逻辑联动 -->
          <el-form-item label="数据表">
            <el-select v-model="tableId" placeholder="请选择数据表" filterable clearable style="width: 100%" @change="databaseChange">
              <el-option v-for="tb in databaseList" :key="tb.id" :label="tb.name" :value="tb.id" />
            </el-select>
          </el-form-item>

          <el-form-item label="视图">
            <el-select v-model="viewId" placeholder="请选择视图" filterable clearable style="width: 100%">
              <el-option v-for="v in viewList" :key="v.id" :label="v.name" :value="v.id" />
            </el-select>
          </el-form-item>

          <!-- 字段选择（文本列） -->
          <el-form-item label="源文本列">
            <el-select v-model="jsonSourceFieldId" placeholder="请选择包含 JSON 的文本列" filterable clearable style="width: 100%">
              <el-option v-for="f in jsonTextFieldList" :key="f.id" :label="f.name" :value="f.id" />
            </el-select>
          </el-form-item>

          <el-form-item>
            <el-button type="primary" :loading="jsonScanLoading" @click="scanJsonKeys">扫描 JSON Key</el-button>
            <el-text style="margin-left: 12px; color: #999">会在当前视图内抽样 {{ JSON_SCAN_LIMIT }} 条</el-text>
          </el-form-item>

          <el-form-item label="可选 Key" v-if="jsonCandidateKeys.length > 0">
            <el-checkbox-group v-model="jsonSelectedKeys">
              <el-checkbox v-for="k in jsonCandidateKeys" :key="k" :label="k">{{ k }}</el-checkbox>
            </el-checkbox-group>
          </el-form-item>

          <el-form-item>
            <el-button type="primary" :disabled="!jsonSelectedKeys.length" :loading="jsonSplitLoading" @click="splitJsonToNewFields">创建新列并填充</el-button>
            <el-text style="margin-left: 12px; color: #999">支持单引号/双引号的 JSON 文本</el-text>
          </el-form-item>
        </el-form>
      </div>
    </div>
  </div>
</template>

<style scoped>
.json-split-page { padding: 4px; }

.markdown-section {
  margin-top: 20px;
  border: 1px solid #e0e0e0;
  border-radius: 12px;
  overflow: hidden;
  background: #fff;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06);
  transition: box-shadow .2s ease;
}
.markdown-section:hover { box-shadow: 0 8px 28px rgba(0, 0, 0, 0.08); }
.section-header { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid #eef0f3; background: linear-gradient(180deg, #fafbfd 0%, #f7f8fa 100%); }
.header-left { display: flex; align-items: center; gap: 8px; }
.section-title { font-size: 14px; font-weight: 600; }
.section-body { padding: 12px 16px; }

/* 表单样式（易错点：表单项间距与响应式） */
.json-form :deep(.el-form-item) { margin-bottom: 12px; }
.json-form :deep(.el-checkbox) { margin-right: 12px; }
</style>