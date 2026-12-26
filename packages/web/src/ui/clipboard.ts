/** Telegram Web opens the app in a frame where the new clipboard API may be blocked. Then the old way is used. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.append(area);
    area.select();
     
    const isCopied = document.execCommand('copy');
    area.remove();
    return isCopied;
  }
}
