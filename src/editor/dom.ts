/** 시트를 만드는 작은 도우미 */
type Child = Node | string;
export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Child[]): HTMLElementTagNameMap[K] => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
};
export const button = (text: string, onclick: () => void, className = ''): HTMLButtonElement => h('button', { type: 'button', onclick, className }, text);
export const field = (name: string, control: HTMLElement, wide = false): HTMLLabelElement => h('label', { className: wide ? 'wide' : '' }, name, control);
