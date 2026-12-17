const unsubscribers = new WeakMap<HTMLElement, () => void>();

export async function onAnimationsFinish(
  element: HTMLElement,
  callback: (_: HTMLElement) => void,
): Promise<void> {
  unsubscribers.get(element)?.();
  const animations = element.getAnimations({ subtree: false });

  if (!animations.length) {
    callback(element);
    return;
  }

  let isSubscribed = true;

  unsubscribers.set(element, () => {
    isSubscribed = false;
    unsubscribers.delete(element);
  });

  await Promise.allSettled(animations.map((v) => v.finished));

  if (isSubscribed) {
    unsubscribers.delete(element);
    callback(element);
  }
}
