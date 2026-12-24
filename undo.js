// Shows what just happened, with a way back. Used wherever a click could lose someone's data.
export function offerUndo(place, message, undo) {
  place.textContent = message;
  if (!undo) return;
  const button = Object.assign(document.createElement("button"), { type: "button", textContent: "Undo" });
  button.addEventListener("click", () => {
    undo();
    place.textContent = "Put back.";
  });
  place.append(button);
}
