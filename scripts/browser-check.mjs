// Browser check of the production build: signs in as each role and clicks
// through the app, the way a person would. It covers what the unit tests and
// the smoke test cannot see: what a role is shown, where it is sent, and
// whether a page throws in the browser.
//
//   yarn build && yarn playwright install chromium && yarn browser-check
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { chromium } from 'playwright'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const instance = join(root, '.claude/skills/live-check/scripts/instance.mjs')
const run = (...args) => spawnSync(process.execPath, [instance, ...args], { encoding: 'utf8' })

const started = run('up')
if (started.status !== 0) {
  console.error(started.stderr || started.stdout)
  process.exit(1)
}
const { url, username, password, dir } = JSON.parse(started.stdout.trim().split('\n').pop())

const failures = []
const check = (ok, what, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || !detail ? '' : ` (${detail})`}`)
  if (!ok) failures.push(what)
}

// Started inside the try below, so a browser that cannot launch still takes
// the instance down.
let browser

/** A signed-in browser for one account, recording everything that goes wrong in it. */
async function session(name, pass) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } })
  const page = await context.newPage()
  const problems = []
  page.on('pageerror', (e) =>
    problems.push(`error on ${new URL(page.url()).pathname}: ${e.message}`)
  )
  page.on('response', (r) => {
    if (r.status() >= 400)
      problems.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`)
  })
  await page.goto(`${url}/login`)
  await page.waitForLoadState('networkidle')
  await page.locator('input').first().fill(name)
  await page.locator('input[type=password]').fill(pass)
  await page.locator('button[type=submit]').click()
  // The app itself, not only a changed address: the page after sign-in is
  // rendered in the browser.
  await page.locator('.app-shell').waitFor()
  await page.waitForLoadState('networkidle')
  const open = async (path) => {
    await page.goto(url + path)
    await page.waitForLoadState('networkidle')
    return new URL(page.url()).pathname
  }
  /** Where the sidebar offers to go. Groups are opened first: their links only exist then. */
  const sidebar = async () => {
    // One at a time: an opened group no longer matches, so the rest move up.
    const closed = page.locator('nav.nav button[aria-expanded=false]')
    while ((await closed.count()) > 0) await closed.first().click()
    return page
      .locator('nav.nav a')
      .evaluateAll((links) => links.map((a) => new URL(a.href).pathname))
  }
  return { context, page, problems, open, sidebar }
}

/** The sidebar offers nothing of what the role may not open, and its links navigate. */
async function checkSidebar(who, account, closed) {
  const links = await account.sidebar()
  const offered = links.filter((to) => closed.includes(to))
  check(
    links.length > 0 && offered.length === 0,
    `${who}: the sidebar offers only what the role may open`,
    `${links.length} links, closed ones offered: ${offered.join(', ')}`
  )
  await account.open('/')
  await account.page.locator('nav.nav a[href="/customers"]').first().click()
  await account.page.waitForURL(`${url}/customers`, { timeout: 10_000 }).catch(() => {})
  check(
    new URL(account.page.url()).pathname === '/customers',
    `${who}: a sidebar link opens its page`
  )
}

/** The same on a phone: the tab bar and its sheets offer only what the role may open. */
async function checkPhoneNav(who, account, closed) {
  const { page } = account
  await page.setViewportSize({ width: 390, height: 800 })
  await account.open('/')
  const offered = []
  const tabs = await page.locator('.mobile-nav__tab').count()
  for (let n = 0; n < tabs; n++) {
    await page.locator('.mobile-nav__tab').nth(n).click()
    const sheet = page.locator('.mobile-nav__sheet')
    // A tab opens its sheet, or the only page of its area.
    if (
      await sheet.waitFor({ timeout: 1500 }).then(
        () => true,
        () => false
      )
    ) {
      offered.push(
        ...(await sheet
          .locator('a.mobile-nav__row')
          .evaluateAll((links) => links.map((a) => new URL(a.href).pathname)))
      )
      await page.keyboard.press('Escape')
      await sheet.waitFor({ state: 'hidden' })
    } else {
      await page.waitForLoadState('networkidle')
      offered.push(new URL(page.url()).pathname)
    }
  }
  const wrong = offered.filter((to) => closed.includes(to))
  check(
    offered.length > 0 && wrong.length === 0,
    `${who}: the phone navigation offers only what the role may open`,
    `${offered.length} links, closed ones offered: ${wrong.join(', ')}`
  )
  await account.open('/')
  // The second tab is Invoicing; the first holds the dashboard and activity.
  await page.locator('.mobile-nav__tab').nth(1).click()
  await page.locator('a.mobile-nav__row[href="/customers"]').click()
  await page.waitForURL(`${url}/customers`, { timeout: 10_000 }).catch(() => {})
  check(
    new URL(page.url()).pathname === '/customers',
    `${who}: a row of the phone navigation opens its page`
  )
  await page.setViewportSize({ width: 1400, height: 1000 })
}

/** Invite an account as the admin and accept the invitation, as the invited person would. */
async function invite(admin, name, email, role) {
  const headers = { origin: url }
  const res = await admin.context.request.post(`${url}/api/team/users`, {
    headers,
    data: { name, email, role }
  })
  const { link } = await res.json()
  const fresh = await browser.newContext()
  const accepted = await fresh.request.post(`${url}/api/invite/${link.split('/').pop()}`, {
    headers,
    data: { password: 'browser-check-pass-1' }
  })
  await fresh.close()
  return res.ok() && accepted.ok()
}

const BOOKS = [
  '/customers',
  '/customers/1',
  '/invoices',
  '/invoices/1',
  '/quotes',
  '/quotes/1',
  '/letters'
]
const MONEY = [
  '/income',
  '/expenses',
  '/payments',
  '/banking',
  '/reminders',
  '/categories',
  '/tax-export'
]
const ADMIN_ONLY = ['/audit', '/triage', '/assistant']

try {
  browser = await chromium.launch()

  // --- Admin -----------------------------------------------------------------
  const admin = await session(username, password)
  for (const path of [
    '/',
    ...BOOKS,
    '/articles',
    '/sales',
    '/procurement',
    ...MONEY,
    '/activity',
    '/audit',
    '/profile',
    '/settings'
  ]) {
    check((await admin.open(path)) === path, `admin opens ${path}`)
  }
  await admin.open('/customers')
  await admin.page.locator('[data-write]:visible').first().click()
  const dialog = admin.page.locator('[role=dialog]')
  const fields = {
    name: 'Browser Check AG',
    email: 'office@browser-check.example',
    phone: '+41 44 000 00 00',
    street: 'Teststrasse 1',
    zip: '8000',
    city: 'Zürich',
    country: 'CH'
  }
  for (const [name, value] of Object.entries(fields)) {
    const input = dialog.locator(`input[name=${name}]`)
    if (!(await input.inputValue())) await input.fill(value)
  }
  await dialog.getByRole('button', { name: 'Save' }).click()
  await admin.page
    .getByText('Browser Check AG')
    .first()
    .waitFor({ timeout: 10_000 })
    .catch(() => {})
  check(
    (await admin.page.getByText('Browser Check AG').count()) > 0,
    'admin creates a customer through the form'
  )
  await admin.open('/audit')
  const history = await admin.page.locator('.page-audit tbody').innerText()
  check(
    history.includes('Signed in') && history.includes('Customers'),
    'the history shows the sign-in and the new customer'
  )
  check(
    admin.problems.length === 0,
    'admin: nothing failed in the browser',
    admin.problems.slice(0, 3).join('; ')
  )

  check(
    await invite(admin, 'Anna Member', 'anna@example.com', 'member'),
    'a member is invited and accepts'
  )
  check(
    await invite(admin, 'Max Accountant', 'max@example.com', 'accountant'),
    'an accountant is invited and accepts'
  )

  // A reminder as a letter. No invoice of the demo data is overdue, so one is made so.
  const db = new Database(join(dir, 'chohle.db'))
  const overdue = db.prepare("SELECT id FROM invoices WHERE status = 'sent' LIMIT 1").get().id
  db.prepare("UPDATE invoices SET due_date = '2020-01-31' WHERE id = ?").run(overdue)
  const finishedLetter = db
    .prepare(
      `INSERT INTO letters (recipient, language, letter_date, subject, body, closing, status, finalized_at)
       VALUES ('ACME AG
Bahnhofstrasse 1
8000 Zürich', 'de', '2026-01-01', 'Test', 'Test', 'Grüsse', 'final', datetime('now'))`
    )
    .run().lastInsertRowid
  db.close()
  await admin.open('/reminders')
  await admin.page.getByRole('button', { name: 'By letter' }).first().click()
  await admin.page.waitForURL(/\/letters\/\d+$/, { timeout: 10_000 }).catch(() => {})
  const reminderLetter = new URL(admin.page.url()).pathname
  check(/^\/letters\/\d+$/.test(reminderLetter), 'admin starts a reminder as a letter')

  // --- Member ------------------------------------------------------------------
  const member = await session('anna@example.com', 'browser-check-pass-1')
  check(new URL(member.page.url()).pathname === '/', 'member lands on the start page')
  check(
    (await member.page.locator('.dashboard-work').count()) === 1,
    'member sees their own work, not the finances'
  )
  for (const path of BOOKS) check((await member.open(path)) === path, `member opens ${path}`)
  for (const path of [...MONEY, ...ADMIN_ONLY, '/procurement']) {
    check((await member.open(path)) === '/', `member is sent away from ${path}`)
  }
  await checkSidebar('member', member, [...MONEY, ...ADMIN_ONLY, '/procurement'])
  await checkPhoneNav('member', member, [...MONEY, ...ADMIN_ONLY, '/procurement'])
  await member.open(reminderLetter)
  check(
    (await member.page.locator('.page-letter-detail').count()) === 1 &&
      (await member.page.locator('.page-letter-detail [data-write]:visible').count()) === 0,
    'member reads a reminder letter and is offered no change'
  )
  for (const [method, path] of [
    ['DELETE', ''],
    ['POST', '/finalize'],
    ['PUT', '']
  ]) {
    const res = await member.context.request.fetch(`${url}/api${reminderLetter}${path}`, {
      method,
      headers: { origin: url },
      data: {
        language: 'de',
        format: 'c5',
        windowSide: 'right',
        date: '2026-01-01',
        recipient: 'x',
        body: 'x'
      }
    })
    check(res.status() === 403, `member may not ${method} a reminder letter${path}`)
  }
  {
    const letter = `${url}/api/letters/${finishedLetter}`
    const headers = { origin: url }
    const asMember = await member.context.request.delete(letter, { headers })
    check(asMember.status() === 403, 'member may not delete a finished letter')
    const picture = await member.context.request.get(`${url}/api/sender/signature`)
    check(picture.status() === 403, 'member may not look at the signature picture')
    const asAdmin = await admin.context.request.delete(letter, { headers })
    check(asAdmin.status() === 200, 'admin deletes a finished letter')
  }
  for (const method of ['PUT', 'DELETE']) {
    const res = await member.context.request.fetch(`${url}/api/letter-templates/1`, {
      method,
      headers: { origin: url },
      data: { name: 'x', subject: 'x', body: 'x', closing: 'x' }
    })
    check(res.status() === 403, `member may not ${method} a shared letter template`)
  }
  {
    const rows = await (await member.context.request.get(`${url}/api/invoices`)).json()
    const paid = rows.find((r) => r.status === 'paid')
    const open = rows.find((r) => r.status !== 'paid')
    const body = (status) => ({
      data: { status, issueDate: '2026-01-01', dueDate: '2026-01-31', items: [] },
      headers: { origin: url }
    })
    const mark = await member.context.request.put(`${url}/api/invoices/${open.id}`, body('paid'))
    check(mark.status() === 403, 'member may not mark an invoice paid')
    const reopen = await member.context.request.put(`${url}/api/invoices/${paid.id}`, body('sent'))
    check(reopen.status() === 403, 'member may not reopen a paid invoice')
    const remove = await member.context.request.delete(`${url}/api/invoices/${paid.id}`, {
      headers: { origin: url }
    })
    check(remove.status() === 403, 'member may not delete a paid invoice')
  }
  await member.open('/customers')
  check(
    (await member.page.locator('[data-write]:visible').count()) > 0,
    'member can add and change'
  )
  check(
    member.problems.length === 0,
    'member: nothing failed in the browser',
    member.problems.slice(0, 3).join('; ')
  )

  // --- Accountant ----------------------------------------------------------------
  const accountant = await session('max@example.com', 'browser-check-pass-1')
  for (const path of [
    '/',
    ...BOOKS,
    '/articles',
    '/sales',
    '/procurement',
    ...MONEY,
    '/activity'
  ]) {
    const at = await accountant.open(path)
    const offered = await accountant.page.locator('[data-write]:visible').count()
    check(
      at === path && offered === 0,
      `accountant reads ${path} and is offered no change`,
      `at ${at}, ${offered} offered`
    )
  }
  for (const path of ADMIN_ONLY)
    check((await accountant.open(path)) === '/', `accountant is sent away from ${path}`)
  await checkSidebar('accountant', accountant, ADMIN_ONLY)
  await checkPhoneNav('accountant', accountant, ADMIN_ONLY)
  const refused = await accountant.context.request.post(`${url}/api/customers`, {
    headers: { origin: url },
    data: { name: 'Not allowed' }
  })
  check(refused.status() === 403, 'the server refuses an accountant who tries anyway')
  // Sending a letter by post is billed: an admin's alone.
  for (const [role, who] of [
    ['member', member],
    ['accountant', accountant]
  ]) {
    for (const action of ['post', 'post/price', 'post/release']) {
      const res = await who.context.request.post(`${url}/api/letters/1/${action}`, {
        headers: { origin: url },
        data: { postage: 'A_POST' }
      })
      check(res.status() === 403, `${role} may not call letters/1/${action}`)
    }
    // So is a payment reminder.
    const dunning = await who.context.request.post(`${url}/api/invoices/1/remind/letter`, {
      headers: { origin: url }
    })
    check(dunning.status() === 403, `${role} may not start a reminder letter`)
  }
  check(
    accountant.problems.length === 0,
    'accountant: nothing failed in the browser',
    accountant.problems.slice(0, 3).join('; ')
  )

  // --- Signing out -----------------------------------------------------------------
  await member.open('/')
  await member.page.locator('.user-btn').click()
  await member.page.getByRole('menuitem', { name: 'Log out' }).click()
  await member.page.waitForURL(`${url}/login`, { timeout: 10_000 }).catch(() => {})
  check(new URL(member.page.url()).pathname === '/login', 'the sidebar signs the member out')
  check(
    (await member.open('/invoices')) === '/login',
    'a signed-out browser is sent to the login page'
  )
} catch (err) {
  check(false, 'the check ran to the end', err.message)
} finally {
  try {
    await browser?.close()
  } finally {
    run('down', dir)
  }
}

if (failures.length) {
  console.error(`\n${failures.length} browser check(s) failed.`)
  process.exit(1)
}
console.log('\nbrowser check passed')
