import Stylis from 'stylis'
import stylisRuleSheet from 'stylis-rule-sheet'

const stylis = new Stylis()

function disableNestingPlugin(...args) {
  let [context, , , parent = [], line, column] = args
  if (context === 2) {
    // replace null characters and trim
    // eslint-disable-next-line no-control-regex
    parent = (parent[0] || '').replace(/\u0000/g, '').trim()
    if (parent.length > 0 && parent.charAt(0) !== '@') {
      throw new Error(
        `Nesting detected at ${line}:${column}. ` +
          'Unfortunately nesting is not supported by styled-jsx.'
      )
    }
  }
}

let generator
let filename
let offset

function findPseudoStart(part) {
  let quote = ''
  let bracketDepth = 0
  let escaped = false
  for (let i = 0; i < part.length; i++) {
    const ch = part[i]
    if (escaped) escaped = false
    else if (ch === '\\') escaped = true
    else if (quote) {
      if (ch === quote) quote = ''
    } else if (ch === '"' || ch === "'") quote = ch
    else if (ch === '[') bracketDepth++
    else if (ch === ']' && bracketDepth > 0) bracketDepth--
    else if (bracketDepth === 0 && ch === ':')
      return part.startsWith(':global(', i) ? -1 : i
  }
  return -1
}

// Stylis uses NUL to separate the part that gets the scope class from a
// pseudo-selector. Supply the missing boundary for attribute-led selectors.
function scopeAttributePseudoPlugin(...args) {
  const [context, , selectors] = args
  if (context !== 1 || !Array.isArray(selectors)) return
  for (let i = 0; i < selectors.length; i++) {
    if (!selectors[i].includes('[') || !selectors[i].includes(':')) continue
    let changed = false
    const parts = selectors[i].split('\0')
    for (let j = 0; j < parts.length; j++) {
      const part = parts[j]
      if (part.trim()[0] !== '[' || !part.includes(':')) continue
      const idx = findPseudoStart(part)
      if (idx > 0) {
        parts[j] = `${part.slice(0, idx)}\0${part.slice(idx)}`
        changed = true
      }
    }
    if (changed) selectors[i] = parts.join('\0')
  }
}

function sourceMapsPlugin(...args) {
  const [context, , , , line, column, length] = args

  // Pre-processed, init source map
  if (context === -1 && generator !== undefined) {
    generator.addMapping({
      generated: {
        line: 1,
        column: 0
      },
      source: filename,
      original: offset
    })

    return
  }

  // Post-processed
  if (context === -2 && generator !== undefined) {
    generator = undefined
    offset = undefined
    filename = undefined

    return
  }

  // Selector/property, update source map
  if ((context === 1 || context === 2) && generator !== undefined) {
    generator.addMapping({
      generated: {
        line: 1,
        column: length
      },
      source: filename,
      original: {
        line: line + offset.line,
        column: column + offset.column
      }
    })
  }
}

/**
 * splitRulesPlugin
 * Used to split a blob of css into an array of rules
 * that can inserted via sheet.insertRule
 */
let splitRules = []

const splitRulesPlugin = stylisRuleSheet(rule => {
  splitRules.push(rule)
})

stylis.use(disableNestingPlugin)
stylis.use(scopeAttributePseudoPlugin)
stylis.use(sourceMapsPlugin)
stylis.use(splitRulesPlugin)
stylis.set({
  cascade: false,
  compress: true
})

/**
 * Public transform function
 *
 * @param {String} hash
 * @param {String} styles
 * @param {Object} settings
 * @return {string}
 */
function transform(hash, styles, settings = {}) {
  generator = settings.generator
  offset = settings.offset
  filename = settings.filename
  splitRules = []

  stylis.set({
    prefix:
      typeof settings.vendorPrefixes === 'boolean'
        ? settings.vendorPrefixes
        : true
  })

  stylis(hash, styles)

  if (settings.splitRules) {
    return splitRules
  }

  return splitRules.join('')
}

export default transform
