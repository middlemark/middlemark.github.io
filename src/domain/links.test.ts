import { describe, expect, it } from 'vitest';
import { linkText, safeUrl } from './links';

describe('trip links', () => {
  it('accepts web addresses, adding https:// when missing', () => {
    expect(safeUrl('https://example.com/topo')).toBe('https://example.com/topo');
    expect(safeUrl(' www.ims.gov.il ')).toBe('https://www.ims.gov.il/');
    expect(safeUrl('http://a.b/c?d=1')).toBe('http://a.b/c?d=1');
  });
  it('refuses anything that is not a web page', () => {
    for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,x', 'file:///etc', 'hello', '', 'mailto:a@b.c']) expect(safeUrl(bad)).toBeNull();
  });
  it('shows the label, or a short address', () => {
    expect(linkText({ url: 'https://www.example.com/topo/', label: ' Topo ' })).toBe('Topo');
    expect(linkText({ url: 'https://www.example.com/topo/' })).toBe('example.com/topo');
  });
});
