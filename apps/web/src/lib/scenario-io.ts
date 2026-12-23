/**
 * 场景 JSON 的浏览器 I/O（工具栏与命令面板共用，FR-24 / FR-71）。
 *
 * 导出：Blob → object URL → 触发下载；导入：临时 <input type=file> → 读取文本。
 * 这里只做 I/O，不做校验/加载 —— 校验与 store 更新仍由 `importJson` 负责。
 */

/** 把场景 JSON 以 `<id>.json` 下载到本地 */
export function downloadScenarioJson(json: string, id: string): void {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${id || 'toposmith'}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

/**
 * 让用户选择并读取一个 .json 场景文件；返回文本内容，用户取消时返回 null。
 * 取消事件在 Chromium/Safari 上可用；旧浏览器不支持 `cancel` 时最多留下一个隐藏 input，
 * 不阻塞界面（命令面板已关闭）。
 */
export function pickScenarioJsonFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.style.display = 'none';
    const cleanup = () => input.remove();
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        cleanup();
        resolve(null);
        return;
      }
      void file
        .text()
        .then((text) => {
          cleanup();
          resolve(text);
        })
        .catch(() => {
          cleanup();
          resolve(null);
        });
    });
    input.addEventListener('cancel', () => {
      cleanup();
      resolve(null);
    });
    document.body.appendChild(input);
    input.click();
  });
}
