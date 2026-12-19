const unregisters = new WeakMap<HTMLElement, () => void>();

export async function onAnimationsFinish(
  element: HTMLElement,
  callback: (_: HTMLElement) => void,
): Promise<void> {
  unregisters.get(element)?.();
  const animations = element.getAnimations({ subtree: false });

  if (!animations.length) {
    callback(element);
    return;
  }

  let isRegistered = true;

  unregisters.set(element, () => {
    isRegistered = false;
    unregisters.delete(element);
  });

  await Promise.allSettled(animations.map((v) => v.finished));

  if (isRegistered) {
    unregisters.delete(element);
    callback(element);
  }
}
