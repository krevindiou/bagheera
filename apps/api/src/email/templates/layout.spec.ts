import { emailButton, renderEmailLayout } from './layout.js';

describe('email/templates/layout', () => {
  describe('renderEmailLayout', () => {
    const html = renderEmailLayout({
      locale: 'en',
      preheader: 'Preview text',
      heading: 'Some heading',
      bodyHtml: '<p>Some body</p>',
    });

    it('includes the locale, preheader, heading and body', () => {
      expect(html).toContain('lang="en"');
      expect(html).toContain('Preview text');
      expect(html).toContain('Some heading');
      expect(html).toContain('<p>Some body</p>');
    });

    it.each([
      ['en', 'Bagheera — personal finance manager'],
      ['fr', 'Bagheera — gestionnaire de finances personnelles'],
    ] as const)('ends with the %s footer', (locale, footer) => {
      expect(renderEmailLayout({ locale, preheader: '', heading: '', bodyHtml: '' })).toContain(
        footer,
      );
    });

    it('loads no remote resources — no <link>, <img>, or url() pointing off-host', () => {
      expect(html).not.toMatch(/<link/i);
      expect(html).not.toMatch(/<img/i);
      expect(html).not.toMatch(/url\(\s*['"]?https?:/i);
      expect(html).not.toContain('fonts.googleapis.com');
      expect(html).not.toContain('fonts.gstatic.com');
    });
  });

  describe('emailButton', () => {
    const XSS_PAYLOAD = '<script>alert(1)</script>';
    const ESCAPED_PAYLOAD = '&lt;script&gt;alert(1)&lt;/script&gt;';

    it('escapes the label', () => {
      const html = emailButton(XSS_PAYLOAD, 'https://example.com', 'Or copy this link:');
      expect(html).toContain(ESCAPED_PAYLOAD);
      expect(html).not.toContain(XSS_PAYLOAD);
    });

    it('escapes the url, in both the button href and the plain-text copy', () => {
      const html = emailButton('Click me', XSS_PAYLOAD, 'Or copy this link:');
      expect(html).toContain(ESCAPED_PAYLOAD);
      expect(html).not.toContain(XSS_PAYLOAD);
    });

    it('puts the given text, escaped, before the plain-text link', () => {
      const html = emailButton('Click me', 'https://example.com', 'Ou copiez ce lien :');
      expect(html).toMatch(/Ou copiez ce lien : <a href="https:\/\/example\.com"/);
      expect(emailButton('Click me', 'https://example.com', XSS_PAYLOAD)).toContain(
        ESCAPED_PAYLOAD,
      );
    });

    it('includes the url as a visible plain-text link', () => {
      const html = emailButton('Click me', 'https://example.com/confirm', 'Or copy this link:');
      expect(html).toContain('https://example.com/confirm');
    });
  });
});
