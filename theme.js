// Runs before the page is drawn, so a saved theme never flashes the wrong colours.
const root = document.documentElement;
try {
  if (localStorage.getItem("theme") === "dark") root.dataset.theme = "dark";
} catch {
  // Storage can be blocked. The page simply starts light.
}
document.addEventListener("DOMContentLoaded", () => {
  const button = document.getElementById("theme");
  const show = () => {
    const dark = root.dataset.theme === "dark";
    button.textContent = dark ? "Light theme" : "Dark theme";
    document.querySelector('meta[name="theme-color"]').content = dark ? "#121512" : "#ffffff";
  };
  button.addEventListener("click", () => {
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem("theme", root.dataset.theme);
    } catch {
      // The choice lasts for this visit only.
    }
    show();
  });
  show();
});
