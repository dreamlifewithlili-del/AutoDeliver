function applyTemplate(template, variables) {
  if (!template) return '';
  let result = String(template);
  for (const [key, value] of Object.entries(variables || {})) {
    const safeValue = value == null ? '' : String(value);
    const re = new RegExp(`\\{\\{\\s*${escapeRegex(key)}\\s*\\}\\}`, 'g');
    result = result.replace(re, safeValue);
  }
  return result;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { applyTemplate };
