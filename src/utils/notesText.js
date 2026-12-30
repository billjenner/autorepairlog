const entities = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }

export function notesText(notes) {
  return (
    String(notes || '')
      // Block boundaries separate words; inline tags such as <b> do not.
      .replace(/<\/?(p|div|br|li|ul|ol|h[1-6]|blockquote|pre|tr|td|hr)\b[^>]*>/gi, ' ')
      .replace(/<\/?[a-z][^>]*>/gi, '')
      .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (match, name) => entities[name])
      .replace(/\s+/g, ' ')
      .trim()
  )
}
