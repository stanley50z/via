import styled from 'styled-components';

export const Pane = styled.div`
  background: var(--gradient);
  display: flex;
  flex: 1;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  background: var(--gradient);
`;

export const CenterPane = styled(Pane)`
  overflow: auto;
  display: block;
`;

export const ConfigureBasePane = styled(Pane)`
  /* The indicator picker replaces the normal canvas, which may be hidden in 2D. */
  &:has([data-o2-preview]) {
    --o2-preview-height: min(500px, 53dvh);
    --o2-preview-top: 0px;
    position: absolute;
    inset: 50px 0 0;
    height: auto;
    padding-top: var(--o2-preview-height);
    box-sizing: border-box;
    background: var(--bg_gradient);
  }

  /* Give the seven O2 settings rows room before the keyboard preview takes its full height. */
  &:has([data-o2-settings]) {
    min-height: min(362px, 54dvh);
  }

  flex-direction: column;
  align-items: center;
  justify-content: space-evenly;
  background: transparent;
  pointer-events: none;
  z-index: 3;
`;
