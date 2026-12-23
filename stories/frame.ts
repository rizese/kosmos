export function story(scene: string) {
  return {
    render() {
      const frame = document.createElement("iframe");
      frame.src = "./stories/index.html?scene=" + scene;
      frame.title = "Kosmos · " + scene;
      frame.style.cssText = "display:block;width:100%;height:100dvh;border:0";
      return frame;
    },
  };
}
