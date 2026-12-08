import { animate } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';

interface AnimatedNumberProps {
  /** 表示する目標数値 */
  value: number;
  /** 数値フォーマット関数 */
  format?: (val: number) => string;
  /** アニメーション秒数（デフォルト 0.45 秒） */
  duration?: number;
  className?: string;
}

/**
 * 数値のカウントアップ／カウントダウンを 60fps で滑らかに描画するコンポーネント
 */
export function AnimatedNumber({
  value,
  format = (v) => Math.round(v).toLocaleString('ja-JP'),
  duration = 0.45,
  className,
}: AnimatedNumberProps) {
  const [displayValue, setDisplayValue] = useState(value);
  const prevValueRef = useRef(value);

  useEffect(() => {
    const from = prevValueRef.current;
    prevValueRef.current = value;

    if (from === value) {
      setDisplayValue(value);
      return;
    }

    const controls = animate(from, value, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        setDisplayValue(latest);
      },
      onComplete: () => {
        setDisplayValue(value);
      },
    });

    return () => {
      controls.stop();
    };
  }, [value, duration]);

  return <span className={className}>{format(displayValue)}</span>;
}
