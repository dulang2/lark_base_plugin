<!--
 * @Version    : v1.00
 * @Author     : Implemented by Assistant
 * @Date       : 2025-08-31
 * @desc       : 查找替换（独立工具页）。支持三种模式：简易替换、正则表达式、字典模式。
-->
<script setup>
  // ========= 依赖导入 =========
  import { ref, watch, onMounted, onUnmounted } from 'vue';
  import { bitable } from '@lark-base-open/js-sdk';
  import { ElMessage, ElMessageBox } from 'element-plus';
  import { useRouter } from 'vue-router';
  import { ROUTE_NAME } from '@/router/index.js';
  import { House, Refresh, QuestionFilled } from '@element-plus/icons-vue';
  import JSON5 from 'json5';

  // ========= 常量定义（避免魔法数字） =========
  const TEXT_FIELD_TYPE = 1; // 飞书多维表：文本字段类型
  const BATCH_SIZE = 100;    // 批量写入单批大小

  // ========= 基础上下文 =========
  const base = bitable.base; // 提前获取，避免未初始化
  const router = useRouter();
  function goHome() {
    try { router.push({ name: ROUTE_NAME.HOME }); } catch (e) { console.error('[FindReplace.goHome] error:', e); }
  }

  // ========= 全局响应式状态 =========
  // 表/视图/字段上下文
  const databaseList = ref([]);
  const tableId = ref('');
  const viewId = ref('');
  const viewList = ref([]);
  const textFieldList = ref([]); // 文本字段
  const sourceFieldId = ref(''); // 选中的字段

  // 模式与输入
  const replaceMode = ref('simple'); // simple | regex | dict
  // 简易模式
  const findText = ref('');
  const replaceText = ref('');
  // 正则模式
  const regexPattern = ref('');
  const regexFlags = ref('g'); // 建议始终包含 g
  const regexReplaceText = ref('');
  // 新增：是否解析替换文本中的转义字符（如 \\n -> 换行）
  const regexParseEscapes = ref(true);
  // 字典模式
  const dictJsonText = ref('');

  // 运行状态与统计
  const refreshLoading = ref(false);
  const findLoading = ref(false);
  const replaceLoading = ref(false);
  const foundTotal = ref(0);
  const affectedCount = ref(0);

  // ========= 工具函数 =========
  // 兼容 IOpenCellValue：提取纯文本（与 JsonSplit.vue 保持一致，减少重复 bug）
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

  // 统计文本中命中的次数（根据模式）
  function countMatches(str) {
    if (!str) return 0;
    const mode = replaceMode.value;
    try {
      if (mode === 'simple') {
        if (!findText.value) return 0;
        let count = 0; let idx = 0; const needle = String(findText.value);
        while (true) {
          const p = str.indexOf(needle, idx);
          if (p === -1) break; count++; idx = p + (needle.length || 1);
        }
        return count;
      } else if (mode === 'regex') {
        if (!regexPattern.value) return 0;
        const flagsSet = new Set((regexFlags.value || 'g').split(''));
        flagsSet.add('g'); // 必须全局
        const reg = new RegExp(regexPattern.value, Array.from(flagsSet).join(''));
        return (str.match(reg) || []).length;
      } else if (mode === 'dict') {
        if (!dictJsonText.value) return 0;
        let map;
        try { map = JSON.parse(dictJsonText.value); } catch (_) {
          try { map = JSON5.parse(dictJsonText.value); } catch (e) { return 0; }
        }
        const keys = Object.keys(map || {});
        if (!keys.length) return 0;
        const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const reg = new RegExp(keys.map(esc).join('|'), 'g');
        return (str.match(reg) || []).length;
      }
      return 0;
    } catch (error) {
      console.warn('[countMatches] error:', error);
      return 0;
    }
  }

  // 新增：将常见转义序列还原为实际字符（仅用于正则替换的“替换为”字段）
  // 注意：不要处理 $1 等分组占位符，避免破坏 JS 替换语义
  function unescapeCommon(text) {
    if (typeof text !== 'string') return text;
    return text
      .replace(/\\n/g, '\n')   // 换行
      .replace(/\\r/g, '\r')   // 回车
      .replace(/\\t/g, '\t')   // 制表符
      .replace(/\\\\/g, '\\'); // 反斜杠本身
  }

  // 根据模式构造替换函数（返回新文本）
  function buildReplace(str) {
    const mode = replaceMode.value;
    try {
      if (mode === 'simple') {
        if (!findText.value) return str;
        return String(str).split(String(findText.value)).join(String(replaceText.value ?? ''));
      } else if (mode === 'regex') {
        if (!regexPattern.value) return str;
        const flagsSet = new Set((regexFlags.value || 'g').split(''));
        flagsSet.add('g');
        const reg = new RegExp(regexPattern.value, Array.from(flagsSet).join(''));
        // 新增：可选解析替换文本中的转义字符，便于用户用 \\n、\\t 等表示真实字符
        let repl = String(regexReplaceText.value ?? '');
        if (regexParseEscapes.value) {
          repl = unescapeCommon(repl);
        }
        return String(str).replace(reg, repl);
      } else if (mode === 'dict') {
        if (!dictJsonText.value) return str;
        let map;
        try { map = JSON.parse(dictJsonText.value); } catch (_) { map = JSON5.parse(dictJsonText.value); }
        if (!map || typeof map !== 'object') return str;
        const keys = Object.keys(map);
        if (!keys.length) return str;
        const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const reg = new RegExp(keys.map(esc).join('|'), 'g');
        return String(str).replace(reg, (m) => String(map[m] ?? m));
      }
      return str;
    } catch (error) {
      console.warn('[buildReplace] error:', error);
      return str;
    }
  }

  // ========= 数据上下文刷新 =========
  async function refreshTextFieldList(currentTable, currentView) {
    try {
      const fieldMetaList = await currentView.getFieldMetaList();
      textFieldList.value = (fieldMetaList || []).filter(f => f?.type === TEXT_FIELD_TYPE);
    } catch (err) {
      console.error('[FindReplace.refreshTextFieldList] error:', err);
    }
  }

  async function refreshContext() {
    refreshLoading.value = true;
    try {
      const prevTableId = tableId.value;
      const prevViewId = viewId.value;
      const prevFieldId = sourceFieldId.value;

      databaseList.value = await base.getTableMetaList();
      if (!databaseList.value?.length) {
        tableId.value = ''; viewId.value = ''; viewList.value = [];
        textFieldList.value = []; sourceFieldId.value = '';
        ElMessage.info('未发现数据表，或无权限访问');
        return;
      }
      const tableMeta = databaseList.value.find(t => t.id === prevTableId) || databaseList.value[0];
      tableId.value = tableMeta.id;

      const table = await base.getTable(tableId.value);
      viewList.value = await table.getViewMetaList();
      let viewMeta = viewList.value.find(v => v.id === prevViewId) || viewList.value[0];
      if (!viewMeta) {
        viewId.value = ''; textFieldList.value = []; sourceFieldId.value = '';
        ElMessage.info('该表当前无视图');
        return;
      }
      viewId.value = viewMeta.id;

      const view = await table.getViewById(viewId.value);
      await refreshTextFieldList(table, view);
      if (textFieldList.value.some(f => f.id === prevFieldId)) {
        sourceFieldId.value = prevFieldId;
      } else {
        sourceFieldId.value = '';
      }
      ElMessage.success('上下文已刷新');
    } catch (error) {
      console.error('[FindReplace.refreshContext] error:', error);
      ElMessage.error('刷新失败，请稍后重试');
    } finally { refreshLoading.value = false; }
  }

  async function databaseChange() {
    try {
      if (!tableId.value) return;
      const table = await base.getTable(tableId.value);
      viewList.value = await table.getViewMetaList();
      const firstViewId = viewList.value[0]?.id || '';
      viewId.value = firstViewId;
      sourceFieldId.value = '';
      if (firstViewId) {
        const view = await table.getViewById(firstViewId);
        await refreshTextFieldList(table, view);
      } else { textFieldList.value = []; }
    } catch (error) { console.error('[FindReplace.databaseChange] error:', error); }
  }

  watch(viewId, async (newValue) => {
    try {
      sourceFieldId.value = '';
      if (!newValue || !tableId.value) return;
      const table = await base.getTable(tableId.value);
      const view = await table.getViewById(newValue);
      await refreshTextFieldList(table, view);
    } catch (error) { console.error('[FindReplace.watch viewId] error:', error); }
  });

  // ========= 查找与替换 =========
  async function findInView() {
    if (!sourceFieldId.value) { ElMessage.warning('请先选择字段'); return; }
    findLoading.value = true; foundTotal.value = 0; affectedCount.value = 0;
    try {
      const table = await base.getTable(tableId.value);
      const view = await table.getViewById(viewId.value);
      const recordIds = await view.getVisibleRecordIdList();
      let total = 0; let affected = 0;
      for (const rid of recordIds) {
        try {
          const cellValue = await table.getCellValue(sourceFieldId.value, rid);
          const text = getTextFromCellValue(cellValue);
          const c = countMatches(text);
          if (c > 0) { total += c; affected++; }
        } catch (e) { console.warn('[FindReplace.find] skip record:', rid, e); }
      }
      foundTotal.value = total; affectedCount.value = affected;
      if (total === 0) ElMessage.info('未找到匹配项'); else ElMessage.success(`找到 ${total} 处，涉及 ${affected} 条记录`);
    } catch (error) {
      console.error('[FindReplace.findInView] error:', error);
      ElMessage.error('查找失败，请稍后重试');
    } finally { findLoading.value = false; }
  }

  async function replaceAllInView() {
    if (!sourceFieldId.value) { ElMessage.warning('请先选择字段'); return; }
    // 基本输入校验，避免误操作
    if (replaceMode.value === 'simple' && !findText.value) { ElMessage.warning('请输入要查找的文本'); return; }
    if (replaceMode.value === 'regex' && !regexPattern.value) { ElMessage.warning('请输入正则表达式'); return; }
    if (replaceMode.value === 'dict' && !dictJsonText.value) { ElMessage.warning('请输入字典 JSON'); return; }

    // 二次确认（尤其是正则全局替换）
    try {
      await ElMessageBox.confirm('此操作将对当前视图内所有可见记录进行批量替换，是否继续？', '确认替换', { type: 'warning' });
    } catch (_) { return; }

    replaceLoading.value = true;
    try {
      const table = await base.getTable(tableId.value);
      const view = await table.getViewById(viewId.value);
      const recordIds = await view.getVisibleRecordIdList();
      let totalChanged = 0; let recChanged = 0;

      for (let i = 0; i < recordIds.length; i += BATCH_SIZE) {
        const batchIds = recordIds.slice(i, i + BATCH_SIZE);
        const payload = [];
        for (const rid of batchIds) {
          try {
            const cellValue = await table.getCellValue(sourceFieldId.value, rid);
            const oldText = getTextFromCellValue(cellValue);
            const newText = buildReplace(oldText);
            if (newText !== oldText) {
              // 估算本条替换次数（用于统计）
              const c = countMatches(oldText);
              if (c > 0) totalChanged += c;
              recChanged++;
              payload.push({ recordId: rid, fields: { [sourceFieldId.value]: newText } });
            }
          } catch (e) { console.warn('[FindReplace.replace] skip record:', rid, e); }
        }
        if (payload.length > 0) {
          try { await table.setRecords(payload); } catch (err) { console.error('[FindReplace.replace] batch write error:', err); }
        }
      }

      foundTotal.value = totalChanged; affectedCount.value = recChanged;
      ElMessage.success(`替换完成：共替换 ${totalChanged} 处，涉及 ${recChanged} 条记录`);
    } catch (error) {
      console.error('[FindReplace.replaceAllInView] error:', error);
      ElMessage.error('替换失败，请稍后重试');
    } finally { replaceLoading.value = false; }
  }

  // ========= 生命周期 =========
  let offSelectionChange = null;
  onMounted(async () => {
    try {
      databaseList.value = await base.getTableMetaList();
      const selection = await base.getSelection();
      tableId.value = selection.tableId || databaseList.value[0]?.id || '';
      await databaseChange();
      if (selection.viewId) { viewId.value = selection.viewId; }
      offSelectionChange = base.onSelectionChange(async (event) => {
        try {
          if (event.tableId && event.tableId !== tableId.value) { tableId.value = event.tableId; await databaseChange(); }
          if (event.viewId && event.viewId !== viewId.value) { viewId.value = event.viewId; }
        } catch (err) { console.error('[FindReplace.onSelectionChange] error:', err); }
      });
    } catch (error) { console.error('[FindReplace.onMounted] init error:', error); }
  });

  onUnmounted(() => { try { if (typeof offSelectionChange === 'function') offSelectionChange(); } catch (e) { console.error('[FindReplace.onUnmounted] error:', e); } });
</script>

<template>
  <div class="find-replace-page">
    <div class="card">
      <div class="section-header">
        <div class="header-left">
          <el-tooltip content="返回主页" placement="bottom">
            <el-button :icon="House" circle @click="goHome" />
          </el-tooltip>
          <div class="section-title">查找替换</div>
        </div>
        <div class="header-right">
          <el-tooltip content="刷新上下文" placement="bottom">
            <el-button :loading="refreshLoading" :icon="Refresh" circle @click="refreshContext" />
          </el-tooltip>
        </div>
      </div>

      <div class="section-body">
        <el-form label-width="110px" class="fr-form">
          <!-- 模式选择 -->
          <el-form-item label="选择模式">
            <el-select v-model="replaceMode" style="width: 100%">
              <el-option label="简易模式" value="simple" />
              <el-option label="正则表达式" value="regex" />
              <el-option label="字典模式" value="dict" />
            </el-select>
          </el-form-item>

          <!-- 表 / 视图 / 字段 -->
          <el-form-item label="选择数据表">
            <el-select v-model="tableId" placeholder="请选择数据表" filterable clearable style="width: 100%" @change="databaseChange">
              <el-option v-for="tb in databaseList" :key="tb.id" :label="tb.name" :value="tb.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="视图">
            <el-select v-model="viewId" placeholder="请选择视图" filterable clearable style="width: 100%">
              <el-option v-for="v in viewList" :key="v.id" :label="v.name" :value="v.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="选择字段">
            <el-select v-model="sourceFieldId" placeholder="请选择文本字段" filterable clearable style="width: 100%">
              <el-option v-for="f in textFieldList" :key="f.id" :label="f.name" :value="f.id" />
            </el-select>
          </el-form-item>

          <!-- 简易模式输入 -->
          <template v-if="replaceMode === 'simple'">
            <el-form-item label="输入查找的文本">
              <el-input v-model="findText" type="textarea" :autosize="{ minRows: 2, maxRows: 4 }" placeholder="请输入" />
            </el-form-item>
            <el-form-item label="替换为">
              <el-input v-model="replaceText" type="textarea" :autosize="{ minRows: 2, maxRows: 4 }" placeholder="请输入" />
            </el-form-item>
          </template>

          <!-- 正则模式输入 -->
          <template v-else-if="replaceMode === 'regex'">
            <el-form-item label="正则表达式">
              <el-input v-model="regexPattern" placeholder="例如：foo|bar 或 (abc)+" />
            </el-form-item>
            <el-form-item label="标志 flags">
              <el-input v-model="regexFlags" placeholder="g, i, m, s, u, y，默认包含 g" />
            </el-form-item>
            <el-form-item label="替换为">
              <el-input v-model="regexReplaceText" type="textarea" :autosize="{ minRows: 2, maxRows: 4 }" placeholder="可使用 $1 等分组引用" />
            </el-form-item>
            <!-- 新增：是否解析替换文本中的转义字符（如 \\n -> 换行） -->
            <el-form-item label="解析转义">
              <div style="display:flex; align-items:center; gap:8px;">
                <el-switch v-model="regexParseEscapes" />
                <el-text style="color:#909399">将 \\n、\\t、\\r 等解析为真实字符</el-text>
              </div>
            </el-form-item>
          </template>

          <!-- 字典模式输入 -->
          <template v-else>
            <el-form-item>
              <template #label>
                <span>字典 JSON</span>
                <el-tooltip placement="top" effect="dark">
                  <template #content>
                    <div style="max-width: 260px; line-height: 1.5">
                      使用 JSON 进行批量查找替换，例如将所有的小写字母 a、b、c 替换成大写：<br/>
                      {"a":"A","b":"B","c":"C"}<br/>
                      注意：JSON 中单斜线 \\ 表示转义字符，如 \n 表示换行符，而 \\\n                      n 则表示 1 个斜线加上 1 个字母 n。
                    </div>
                  </template>
                  <el-icon style="margin-left: 4px; color:#909399; cursor: help"><QuestionFilled /></el-icon>
                </el-tooltip>
              </template>
              <el-input v-model="dictJsonText" type="textarea" :autosize="{ minRows: 4, maxRows: 8 }" placeholder='{"a":"A","b":"B"}' />
            </el-form-item>
          </template>

          <el-form-item>
            <el-button type="primary" :loading="findLoading" @click="findInView">查找</el-button>
            <el-button type="danger" :loading="replaceLoading" style="margin-left: 8px" @click="replaceAllInView">全部替换</el-button>
            <el-text style="margin-left: 12px; color: #999">找到 {{ foundTotal }} 处，涉及 {{ affectedCount }} 条记录</el-text>
          </el-form-item>
        </el-form>
      </div>
    </div>
  </div>
</template>

<style scoped>
.find-replace-page { padding: 4px; }
.card { margin-top: 20px; border: 1px solid #e0e0e0; border-radius: 12px; overflow: hidden; background: #fff; box-shadow: 0 4px 20px rgba(0,0,0,.06); transition: box-shadow .2s ease; }
.card:hover { box-shadow: 0 8px 28px rgba(0,0,0,.08); }
.section-header { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid #eef0f3; background: linear-gradient(180deg, #fafbfd 0%, #f7f8fa 100%); }
.header-left { display: flex; align-items: center; gap: 8px; }
.section-title { font-size: 14px; font-weight: 600; }
.section-body { padding: 12px 16px; }
.fr-form :deep(.el-form-item) { margin-bottom: 12px; }
</style>