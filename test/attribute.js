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

test('generate attribute for mixed modes (global, static, dynamic)', async t => {
  const { code } = await transform('./fixtures/attribute-generation-modes.js')
  t.snapshot(code)
})
