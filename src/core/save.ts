// 保存（SPEC.md「4.3 Web Share で保存」）。
import type { SaveResult, SaveService } from '../types/app';

function download(file: File): SaveResult {
  try {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.append(link);
    link.click();
    link.remove();
    // すぐに解放するとダウンロードが始まらないブラウザがある
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}

export const saveService: SaveService = {
  // share はタップ直後でないと失敗するので、呼ぶ前に await を挟まない
  async save(file) {
    const data: ShareData = { files: [file] };
    if (!navigator.canShare?.(data)) return download(file);
    try {
      await navigator.share(data);
      return 'shared';
    } catch (error) {
      return (error as { name?: unknown } | null)?.name === 'AbortError' ? 'cancelled' : 'failed';
    }
  },
};
