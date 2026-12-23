const packages = document.querySelectorAll(".package");
const previewTitle = document.getElementById("preview-title");
const previewDescription = document.getElementById("preview-description");
const previewButton = document.getElementById("preview-button");
let selectedPackage = null;

packages.forEach((button) => {
  button.addEventListener("click", () => {
    packages.forEach((item) => item.classList.remove("selected"));
    button.classList.add("selected");
    selectedPackage = {
      coins: Number(button.dataset.coins),
      reward: button.dataset.reward
    };
    previewTitle.textContent = `${selectedPackage.coins.toLocaleString()} coins selected`;
    previewDescription.textContent = `Proposed reward preview: ${selectedPackage.reward}. This is sample information only; no coins are deducted and no Lagos Life account is contacted.`;
    previewButton.disabled = false;
  });
});

previewButton.addEventListener("click", () => {
  if (!selectedPackage) return;
  previewTitle.textContent = "Preview ready";
  previewDescription.textContent = `You selected ${selectedPackage.coins.toLocaleString()} coins for a proposed ${selectedPackage.reward} reward. This demo cannot process or send game currency.`;
  previewButton.textContent = "Preview selected";
  previewButton.disabled = true;
});
