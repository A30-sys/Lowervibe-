import React from 'react';
import { useLongPress } from '../../hooks/useLongPress';

interface LongPressDivProps extends React.HTMLAttributes<HTMLDivElement> {
  onLongPress: () => void;
  delay?: number;
  disabledLongPress?: boolean;
}

export const LongPressDiv: React.FC<LongPressDivProps> = ({
  onLongPress,
  delay = 450,
  disabledLongPress = false,
  className = '',
  children,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onPointerLeave,
  onClickCapture,
  onContextMenu,
  ...rest
}) => {
  const { isPressing, bind } = useLongPress({
    delay,
    disabled: disabledLongPress,
    onLongPress,
  });

  return (
    <div
      {...rest}
      className={`${className}${isPressing ? ' lv-longpress-active' : ''}`}
      onPointerDown={(e) => {
        bind.onPointerDown(e);
        onPointerDown?.(e);
      }}
      onPointerMove={(e) => {
        bind.onPointerMove(e);
        onPointerMove?.(e);
      }}
      onPointerUp={(e) => {
        bind.onPointerUp();
        onPointerUp?.(e);
      }}
      onPointerCancel={(e) => {
        bind.onPointerCancel();
        onPointerCancel?.(e);
      }}
      onPointerLeave={(e) => {
        bind.onPointerLeave();
        onPointerLeave?.(e);
      }}
      onClickCapture={(e) => {
        bind.onClickCapture(e);
        onClickCapture?.(e);
      }}
      onContextMenu={(e) => {
        bind.onContextMenu(e);
        onContextMenu?.(e);
      }}
    >
      {children}
    </div>
  );
};
