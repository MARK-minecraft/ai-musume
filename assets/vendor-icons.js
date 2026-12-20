/* 模型厂商标识：原创几何小图标（非官方 Logo），新厂商自动使用首字母徽章 */
export const VENDOR_ICONS = {
  'Anthropic': {
    bg: '#D97757',
    svg: '<path d="M12 5v14M5.5 8.5l13 7M18.5 8.5l-13 7"/>'
  },
  '深度求索': {
    bg: '#3B6EF5',
    svg: '<path d="M3.5 14.8c2.6-4.6 5.4-4.6 8.2 0s5.6 4.6 8.8 0"/><path d="M8.2 9.2c1.1-1.5 2.6-2.3 4.4-2.3"/>'
  },
  '字节跳动': {
    bg: '#D8392E',
    svg: '<path d="M9.5 16.5V7l7-1.8v9.2"/><circle cx="7.2" cy="16.5" r="2.2"/><circle cx="14.2" cy="14.4" r="2.2"/>'
  },
  '月之暗面': {
    bg: '#5B5BD6',
    svg: '<path d="M15.6 4.6a7.6 7.6 0 1 0 3.8 13.2 6 6 0 0 1-3.8-13.2z" fill="currentColor" stroke="none"/>'
  },
  'OpenAI': {
    bg: '#10A37F',
    svg: '<path d="M12 4.4l6.4 3.8v7.6L12 19.6l-6.4-3.8V8.2z"/><circle cx="12" cy="12" r="2.1"/>'
  },
  'Google': {
    bg: '#7C6CF6',
    svg: '<path d="M12 4l2.2 5.8L20 12l-5.8 2.2L12 20l-2.2-5.8L4 12l5.8-2.2z" fill="currentColor" stroke="none"/>'
  },
  '阿里巴巴': {
    bg: '#6C72F5',
    svg: '<path d="M6.2 15.2a3.1 3.1 0 0 1 .4-6.2A4.4 4.4 0 0 1 15 9.8a3 3 0 0 1 2.4 5.4z"/>'
  },
  'xAI': {
    bg: '#2B2B33',
    svg: '<path d="M5.2 5.2l13.6 13.6M18.8 5.2L5.2 18.8"/>'
  },
  'MiniMax': {
    bg: '#F0786A',
    svg: '<path d="M3.8 12h2.1l1.8-4.8 2.8 9.6 2.8-9.6 1.8 4.8h4.9"/>'
  },
  '智谱': {
    bg: '#3E63C8',
    svg: '<path d="M6.6 7.6h10.8L6.6 16.4h10.8"/>'
  },
  'Perplexity': {
    bg: '#1F7A8C',
    svg: '<path d="M12 4.5v15M4.5 12h15M7.2 7.2l9.6 9.6M16.8 7.2l-9.6 9.6"/>'
  },
  '百度': {
    bg: '#2952CC',
    svg: '<circle cx="7" cy="9.2" r="1.5" fill="currentColor" stroke="none"/><circle cx="11" cy="6.8" r="1.5" fill="currentColor" stroke="none"/><circle cx="15" cy="8" r="1.4" fill="currentColor" stroke="none"/><path d="M8.4 16.2c0-2.3 1.6-4 3.8-4s3.8 1.7 3.8 4c0 1.4-1.1 2.2-2.4 2.2h-2.8c-1.3 0-2.4-.8-2.4-2.2z" fill="currentColor" stroke="none"/>'
  },
  'Mistral AI': {
    bg: '#E0622E',
    svg: '<path d="M5 9h9a2.4 2.4 0 1 0-2.4-2.9M4 13h13a2.4 2.4 0 1 1-2.4 3.1"/>'
  },
  'Meta': {
    bg: '#0866FF',
    svg: '<path d="M12 12c-2-3.4-6.4-3.4-6.4 0s4.4 3.4 6.4 0 6.4-3.4 6.4 0-4.4 3.4-6.4 0z"/>'
  }
};

function escChar(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function vendorIconHTML(vendor, accent = '#D97757') {
  const key = String(vendor ?? '').trim();
  const def = VENDOR_ICONS[key];
  if (def) {
    return `<span class="v-ico" style="--vbg:${def.bg}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">${def.svg}</svg></span>`;
  }
  const ch = key ? [...key][0].toUpperCase() : '?';
  return `<span class="v-ico" style="--vbg:${accent || '#D97757'}" aria-hidden="true"><b>${escChar(ch)}</b></span>`;
}