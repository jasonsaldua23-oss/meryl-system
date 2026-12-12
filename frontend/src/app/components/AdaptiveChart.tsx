import { Children, cloneElement, isValidElement, useState, type ReactElement, type ReactNode } from 'react';
import { ResponsiveContainer } from 'recharts';
import { useIsMobile } from './ui/use-mobile';

const compact = (value: number) => new Intl.NumberFormat('en-PH', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
type ChartNode = ReactElement<Record<string, any>>;

function adapt(node: ReactNode, mobile: boolean): ReactNode {
  const mapped = Children.map(node, child => {
    if (!isValidElement(child)) return child;
    const element = child as ChartNode;
    const type = element.type as { displayName?: string; name?: string };
    const name = type?.displayName || type?.name || '';
    const props: Record<string, any> = {};
    if (mobile && /^(Area|Bar|Line|Pie)$/.test(name)) props.isAnimationActive = false;
    let nested = element.props.children;
    if (mobile && name === 'BarChart' && !element.props.layout) {
      const axes = Children.toArray(nested).filter(isValidElement) as ChartNode[];
      const nameOf = (node: ChartNode) => (node.type as { displayName?: string })?.displayName;
      const x = axes.find(node => nameOf(node) === 'XAxis');
      const ys = axes.filter(node => nameOf(node) === 'YAxis');
      const data = element.props.data as Record<string, unknown>[] | undefined;
      const key = x?.props.dataKey;
      if (typeof key === 'string' && /name|category|brand|product/i.test(key) && ys.length === 1 && data?.some(row => typeof row[key] === 'string' && !Number.isFinite(Number(row[key])))) {
        props.layout = 'vertical';
        props.margin = { top: 8, right: 20, left: 0, bottom: 8 };
        nested = axes.map(node => nameOf(node) === 'XAxis'
          ? cloneElement(node, { type: 'number', dataKey: undefined, tickFormatter: compact, fontSize: 10, angle: 0 })
          : nameOf(node) === 'YAxis' ? cloneElement(node, { type: 'category', dataKey: key, width: 88, fontSize: 10, tickFormatter: (value: unknown) => String(value).length > 14 ? `${String(value).slice(0, 13)}…` : String(value) }) : node);
      }
    }
    if (/^(AreaChart|BarChart|LineChart|ComposedChart)$/.test(name)) props.accessibilityLayer = true;
    if (mobile && name === 'XAxis' && element.props.type !== 'number') Object.assign(props, { minTickGap: 32, interval: 'preserveStartEnd', fontSize: 10, angle: 0 });
    if (mobile && name === 'YAxis' && element.props.type !== 'category') Object.assign(props, { width: 42, fontSize: 10, tickFormatter: element.props.tickFormatter || compact });
    if (mobile && name === 'Tooltip') Object.assign(props, { trigger: 'click', allowEscapeViewBox: { x: false, y: false }, wrapperStyle: { ...element.props.wrapperStyle, maxWidth: 'min(240px, 75vw)', whiteSpace: 'normal' } });
    if (mobile && name === 'Legend') props.wrapperStyle = { ...element.props.wrapperStyle, fontSize: 11, paddingTop: 8 };
    if (nested) props.children = adapt(nested, mobile);
    return cloneElement(element, props);
  });
  return isValidElement(node) ? mapped?.[0] : mapped;
}

/** Keep charts touch-readable and expose the exact values without relying on hover. */
export function AdaptiveChart({ children, height = 260, ...props }: React.ComponentProps<typeof ResponsiveContainer>) {
  const mobile = useIsMobile();
  const [showData, setShowData] = useState(false);
  const chart = Children.toArray(children).find(isValidElement) as ChartNode | undefined;
  const pie = Children.toArray(chart?.props.children).find(child => isValidElement(child) && Array.isArray((child.props as Record<string, any>).data)) as ChartNode | undefined;
  const rows: Record<string, unknown>[] = Array.isArray(chart?.props.data) ? chart.props.data : pie?.props.data || [];
  const keys = [...new Set(rows.flatMap(row => Object.keys(row).filter(key => ['string', 'number'].includes(typeof row[key]))))];
  // Percent-height charts live in a sized parent; preserve that sizing contract.
  const percentageHeight = typeof height === 'string' && height.includes('%');
  return <div className="adaptive-chart" style={percentageHeight ? { height: '100%' } : undefined}>
    <ResponsiveContainer {...props} height={mobile && !percentageHeight ? Math.min(Number(height) || 260, 260) : height}>
      {adapt(children, mobile) as ReactElement}
    </ResponsiveContainer>
    {mobile && rows.length > 0 && !percentageHeight && <>
      <div className="chart-mobile-help"><span>Tap chart for values</span><button type="button" aria-expanded={showData} onClick={() => setShowData(value => !value)}>{showData ? 'Hide data' : 'View data'}</button></div>
      {showData && <div className="chart-data-list" role="region" aria-label="Chart values">{rows.map((row, i) => <dl key={i}>{keys.map(key => <div key={key}><dt>{key.replace(/([A-Z])/g, ' $1')}</dt><dd>{typeof row[key] === 'number' ? Number(row[key]).toLocaleString('en-PH') : String(row[key])}</dd></div>)}</dl>)}</div>}
    </>}
  </div>;
}
