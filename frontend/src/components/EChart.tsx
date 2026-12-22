import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import type { ChartSpec } from "../types";

interface Props {
  spec: ChartSpec;
  height?: number;
}

export function EChart({ spec, height = 240 }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    if (!chartRef.current) {
      chartRef.current = echarts.init(containerRef.current);
    }
    const chart = chartRef.current;

    const labels = spec.data.map((d) => String(d[spec.x_axis] ?? ""));
    const values = spec.data.map((d) => Number(d[spec.y_axis] ?? 0));

    const option: echarts.EChartsOption =
      spec.type === "pie"
        ? {
            backgroundColor: "transparent",
            tooltip: { trigger: "item" },
            legend: {
              bottom: 0,
              textStyle: { color: "#6b7280", fontSize: 11 },
            },
            series: [
              {
                name: spec.title,
                type: "pie",
                radius: ["40%", "68%"],
                center: ["50%", "44%"],
                label: { color: "#111827", fontSize: 11 },
                data: spec.data.map((d) => ({
                  name: String(d[spec.x_axis] ?? ""),
                  value: Number(d[spec.y_axis] ?? 0),
                })),
              },
            ],
          }
        : {
            backgroundColor: "transparent",
            tooltip: { trigger: "axis" },
            grid: { left: 42, right: 16, top: 24, bottom: 28 },
            xAxis: {
              type: "category",
              data: labels,
              axisLabel: { color: "#6b7280", fontSize: 11 },
              axisLine: { lineStyle: { color: "#e5e7eb" } },
            },
            yAxis: {
              type: "value",
              axisLabel: { color: "#6b7280", fontSize: 11 },
              splitLine: { lineStyle: { color: "#f3f4f6" } },
            },
            series: [
              {
                name: spec.y_axis,
                type: spec.type,
                smooth: spec.type === "line",
                symbolSize: 7,
                data: values,
                label: {
                  show: spec.type === "line" && values.length <= 12,
                  position: "top",
                  color: "#111827",
                  fontSize: 11,
                  fontWeight: 600,
                },
                itemStyle: {
                  color: "#10b981",
                  borderRadius: spec.type === "bar" ? [6, 6, 0, 0] : 0,
                },
                lineStyle: { width: 2.5, color: "#10b981" },
                areaStyle:
                  spec.type === "line"
                    ? {
                        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                          { offset: 0, color: "rgba(16, 185, 129, 0.25)" },
                          { offset: 1, color: "rgba(16, 185, 129, 0.02)" },
                        ]),
                      }
                    : undefined,
              },
            ],
          };

    chart.setOption(option, true);

    const onResize = () => chart.resize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
    };
  }, [spec]);

  useEffect(() => {
    return () => {
      chartRef.current?.dispose();
      chartRef.current = null;
    };
  }, []);

  return <div ref={containerRef} style={{ width: "100%", height }} />;
}
