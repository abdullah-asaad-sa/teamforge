import sanitizeHtml from 'sanitize-html';

const dirtyHtml = '<script>alert("xss")</script><b>Safe comment</b><img src=x onerror="alert(1)">';
const cleanHtml = sanitizeHtml(dirtyHtml, {
  allowedTags: ['b', 'i', 'em', 'strong', 'code', 'pre', 'p', 'br', 'ul', 'ol', 'li'],
  allowedAttributes: {},
});

if (cleanHtml !== '<b>Safe comment</b>') {
  throw new Error(\`Unexpected sanitizer output: \${cleanHtml}\`);
}

console.log('sanitize-html runtime smoke test passed.');
