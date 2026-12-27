import { renderToStaticMarkup } from "react-dom/server"
import { expect, it, vi } from "vitest"
import { AppContext, type AppContextValue } from "../../app-context.ts"
import { DEFAULT_SETTINGS } from "../../lib/settings.ts"
import { Page } from "../layout.tsx"

function renderPage(goBack: AppContextValue["goBack"]) {
  const app: AppContextValue = {
    settings: DEFAULT_SETTINGS,
    apiKey: "",
    models: null,
    chosenModels: null,
    getClient: vi.fn<AppContextValue["getClient"]>(),
    open: vi.fn<AppContextValue["open"]>(),
    replace: vi.fn<AppContextValue["replace"]>(),
    goBack,
    goHome: vi.fn<AppContextValue["goHome"]>(),
  }
  return renderToStaticMarkup(
    <AppContext value={app}>
      <Page title="Cài đặt">Nội dung</Page>
    </AppContext>,
  )
}

it("gives every screen opened from another one a way back", () => {
  expect(renderPage(vi.fn<() => void>())).toContain("Quay lại")
  expect(renderPage(null)).not.toContain("Quay lại")
})
