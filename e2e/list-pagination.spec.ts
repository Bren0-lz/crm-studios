import { test, expect, login, seedPatient } from "./fixtures.js";

test("mantém a paginação acessível no início e durante a rolagem da lista", async ({
  page,
  api,
}) => {
  for (let index = 1; index <= 82; index++) {
    await seedPatient(
      api,
      `Cliente paginação ${String(index).padStart(2, "0")}`,
    );
  }
  await login(page);
  await page.goto("/clientes");
  await page
    .getByPlaceholder("Buscar por nome, CPF ou telefone")
    .fill("Cliente paginação");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  const menu = page.getByRole("navigation", { name: "Paginação de clientes" });
  await expect(menu).toContainText("Página 1 de 4 · 82 clientes");
  await expect(menu).toBeInViewport({ ratio: 1 });
  const size = menu.getByRole("combobox", { name: "Itens por página" });
  await size.selectOption("10");
  const last = menu.getByRole("button", { name: "Página 9", exact: true });
  await expect(last).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => window.scrollBy(0, window.innerHeight / 2));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(menu).toBeInViewport({ ratio: 1 });
  await menu.getByRole("button", { name: "Ir para outra página" }).click();
  const jump = menu.getByRole("spinbutton", { name: "Ir para página" });
  await expect(jump).toBeInViewport({ ratio: 1 });
  await jump.fill("6");
  await jump.press("Enter");
  await expect(
    page.getByRole("button", { name: "Editar Cliente paginação 51" }),
  ).toBeVisible();
  await last.click();
  await expect(last).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("button", { name: "Editar Cliente paginação 82" }),
  ).toBeVisible();
  await expect(menu.getByRole("button", { name: "Próxima" })).toBeDisabled();
  await size.selectOption("100");
  await expect(
    menu.getByRole("button", { name: "Página 1", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".patient-row")).toHaveCount(82);
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  await expect(menu).toBeInViewport({ ratio: 1 });
  const finalRow = page.locator(".patient-row").last();
  const rowBox = await finalRow.boundingBox();
  const menuBox = await menu.boundingBox();
  expect(rowBox!.y + rowBox!.height).toBeLessThanOrEqual(menuBox!.y);
});
