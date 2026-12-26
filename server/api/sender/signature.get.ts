// Shown on the business profile only. A signature is not for everyone who can
// sign in, so unlike the logo it is the admin's to look at.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  setHeader(event, 'Cache-Control', 'private, no-store')
  return serveUpload(event, signaturePath(useDb()))
})
