// Packages
import test from 'ava'

// Ours
import plugin from '../src/babel'
import _transform, { transformSource } from './_transform'

const transform = (file, opts = {}) =>
  _transform(file, {
    plugins: [plugin],
    ...opts
  })

test('rewrites className', async t => {
  const { code } = await transform(
    './fixtures/attribute-generation-classname-rewriting.js'
  )
  t.snapshot(code)
})

test('preserves object spread property names when adding the scoped class', async t => {
  const { code } = await transformSource(
    `export default function render(className, key) {
      return <div>
        <i {...{ 'className': 'quoted' }} />
        <i {...{ ['className']: 'literal' }} />
        <i className="before" {...{ [className]: 'dynamic' }} />
        <i {...{ [key()]: 'dynamic' }} className="after" />
        <i {...{ [key()]: 'once' }} />
        <i {...{ 'className': 'first', className: 'last' }} />
        <style jsx>{'i { color: red }'}</style>
      </div>
    }`,
    {
      plugins: [
        [plugin, { styleModule: '../src/style' }],
        '@babel/plugin-transform-modules-commonjs'
      ],
      presets: ['@babel/preset-react']
    }
  )
  const exports = {}
  new Function('React', 'require', 'exports', code)(
    require('react'),
    require,
    exports
  )
  for (const name of ['className', 'title']) {
    let calls = 0
    const { props } = exports.default(name, () => {
      calls++
      return name
    })
    const [quoted, literal, before, after, once, repeated] = props.children
    const scoped = props.className
    t.regex(scoped, /^jsx-\d+$/)
    t.is(quoted.props.className, `${scoped} quoted`)
    t.is(literal.props.className, `${scoped} literal`)
    t.is(
      before.props.className,
      `${scoped} ${name === 'title' ? 'before' : 'dynamic'}`
    )
    t.is(after.props.className, `${scoped} after`)
    t.is(before.props.title, name === 'title' ? 'dynamic' : undefined)
    t.is(after.props.title, before.props.title)
    t.is(
      once.props.className.trim(),
      name === 'className' ? `${scoped} once` : scoped
    )
    t.is(once.props.title, name === 'title' ? 'once' : undefined)
    t.is(calls, 2)
    t.is(repeated.props.className, `${scoped} last`)
  }
})

test('preserves sibling prop evaluation order for non-pure spread className values', async t => {
  const { code } = await transformSource(
    `export default function render() {
      const labels = ['primary', 'Save']
      const unquotedLabels = ['secondary', 'Cancel']
      const computedLabels = ['tertiary', 'Delete']
      const attrLabels = ['fourth', 'Apply']
      const spreadLabels = ['unused', 'kept']
      let state = 'init'
      const read = () => state
      const mutate = next => (state = next)
      let cls = 'initial'
      const getNone = () => undefined
      const override = { className: 'override' }
      return <div>
        <button {...{ 'className': labels.shift(), title: labels.shift() }} />
        <button {...{ className: unquotedLabels.shift(), title: unquotedLabels.shift() }} />
        <button {...{ ['className']: computedLabels.shift(), title: computedLabels.shift() }} />
        <button {...{ 'data-a': mutate('first'), className: read(), 'data-b': mutate('second') }} />
        <button {...{ 'className': cls, title: (cls = 'mutated') }} />
        <button {...{ 'className': attrLabels.shift() }} title={attrLabels.shift()} />
        <button {...{ 'className': spreadLabels.shift() }} {...override} data-left={spreadLabels[0]} />
        <button className="before" {...{ 'className': getNone(), title: 'none' }} />
        <button {...{ 'className': 'initial', ...override }} />
        <button {...{ 'className': 'pure', title: 'static' }} />
        <style jsx>{'button { color: red }'}</style>
      </div>
    }`,
    {
      plugins: [
        [plugin, { styleModule: '../src/style' }],
        '@babel/plugin-transform-modules-commonjs'
      ],
      presets: ['@babel/preset-react']
    }
  )
  const exports = {}
  new Function('React', 'require', 'exports', code)(
    require('react'),
    require,
    exports
  )
  const { props } = exports.default()
  const [
    quoted,
    unquoted,
    computed,
    middle,
    mutableId,
    followingAttr,
    followingSpread,
    undefinedOverride,
    objectSpreadOverride,
    pureLiteral
  ] = props.children
  const scoped = props.className
  t.regex(scoped, /^jsx-\d+$/)

  t.is(quoted.props.title, 'Save')
  t.is(quoted.props.className, `${scoped} primary`)

  t.is(unquoted.props.title, 'Cancel')
  t.is(unquoted.props.className, `${scoped} secondary`)

  t.is(computed.props.title, 'Delete')
  t.is(computed.props.className, `${scoped} tertiary`)

  t.is(middle.props['data-a'], 'first')
  t.is(middle.props.className, `${scoped} first`)
  t.is(middle.props['data-b'], 'second')

  t.is(mutableId.props.className, `${scoped} initial`)
  t.is(mutableId.props.title, 'mutated')

  t.is(followingAttr.props.title, 'Apply')
  t.is(followingAttr.props.className, `${scoped} fourth`)

  t.is(followingSpread.props.className, `${scoped} override`)
  t.is(followingSpread.props['data-left'], 'kept')

  t.is(undefinedOverride.props.title, 'none')
  t.is(undefinedOverride.props.className.trim(), scoped)

  t.is(objectSpreadOverride.props.className, `${scoped} override`)

  t.is(pureLiteral.props.title, 'static')
  t.is(pureLiteral.props.className, `${scoped} pure`)
})

test('invokes object spread className getters once', async t => {
  const { code } = await transformSource(
    `export default function render(key, counts) {
      return <div>
        <button className="before" {...{
          get [key]() {
            counts.computed++
            return 'dynamic-' + counts.computed
          }
        }} />
        <button {...{
          prefix: 'static',
          get className() {
            counts.static++
            return this.prefix + '-' + counts.static
          }
        }} />
        <button {...{
          get 'className'() {
            counts.quoted++
            return 'quoted-' + counts.quoted
          }
        }} />
        <button {...{
          get ['className']() {
            counts.literal++
            return 'literal-' + counts.literal
          }
        }} />
        <button {...{
          get className() {
            counts.overwritten++
            return 'stale'
          },
          className: 'final'
        }} />
        <style jsx>{'button { color: red }'}</style>
      </div>
    }`,
    {
      plugins: [
        [plugin, { styleModule: '../src/style' }],
        '@babel/plugin-transform-modules-commonjs'
      ],
      presets: ['@babel/preset-react']
    }
  )
  const exports = {}
  new Function('React', 'require', 'exports', code)(
    require('react'),
    require,
    exports
  )

  for (const key of ['className', 'title']) {
    const counts = {
      computed: 0,
      static: 0,
      quoted: 0,
      literal: 0,
      overwritten: 0
    }
    const { props } = exports.default(key, counts)
    const [
      computed,
      staticGetter,
      quotedGetter,
      literalGetter,
      overwrittenGetter
    ] = props.children
    const scoped = props.className
    t.regex(scoped, /^jsx-\d+$/)

    t.is(counts.computed, 1)
    t.is(
      computed.props.className,
      `${scoped} ${key === 'className' ? 'dynamic-1' : 'before'}`
    )
    t.is(computed.props.title, key === 'title' ? 'dynamic-1' : undefined)

    t.is(counts.static, 1)
    t.is(staticGetter.props.className, `${scoped} static-1`)

    t.is(counts.quoted, 1)
    t.is(quotedGetter.props.className, `${scoped} quoted-1`)

    t.is(counts.literal, 1)
    t.is(literalGetter.props.className, `${scoped} literal-1`)

    t.is(counts.overwritten, 0)
    t.is(overwrittenGetter.props.className, `${scoped} final`)
  }
})

test('generate attribute for mixed modes (global, static, dynamic)', async t => {
  const { code } = await transform('./fixtures/attribute-generation-modes.js')
  t.snapshot(code)
})
