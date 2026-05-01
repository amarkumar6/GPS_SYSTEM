const form = document.querySelector("#loginForm");
const message = document.querySelector("#loginMessage");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "Checking password...";

  const params = new URLSearchParams(window.location.search);
  const next = params.get("next") || "/evaluator";
  const body = new URLSearchParams(new FormData(form));

  try {
    const response = await fetch("/api/evaluator/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body
    });

    if (!response.ok) {
      message.textContent = "Wrong password.";
      return;
    }

    window.location.assign(next.startsWith("/") ? next : "/evaluator");
  } catch (_error) {
    message.textContent = "Login failed. Try again.";
  }
});
