
export default function WorkArea({
    workWidth,
    workHeight,
    paths,
    originX,
    originY,
    scale,
    fits,
    simulation,
}) {

    const verticalLines = Array.from(
        { length: Math.floor(workWidth / 10) + 1 },
        (_, index) => index * 10
    );

    const horizontalLines = Array.from(
        { length: Math.floor(workHeight / 10) + 1 },
        (_, index) => index * 10
    );

    return (

        <div className="work-area-container">

            <div className="work-area-toolbar">

                <div>
                    <span className="work-area-dot"></span>
                    SUPERFICIE VIRTUAL
                </div>

                <span>
                    {workWidth} × {workHeight} mm
                </span>

            </div>

            <div className="work-area-viewport">

                <svg
                    viewBox={`0 0 ${workWidth} ${workHeight}`}
                    className="work-area-svg"
                    role="img"
                    aria-label="Previsualizacion del area de trabajo CNC"
                >

                    {/* FONDO */}

                    <rect
                        x="0"
                        y="0"
                        width={workWidth}
                        height={workHeight}
                        fill="#0a1422"
                    />

                    {/* CUADRICULA VERTICAL */}

                    {verticalLines.map((x) => (

                        <line
                            key={`vertical-${x}`}
                            x1={x}
                            y1="0"
                            x2={x}
                            y2={workHeight}
                            stroke="#26394f"
                            strokeWidth="0.18"
                            vectorEffect="non-scaling-stroke"
                        />

                    ))}

                    {/* CUADRICULA HORIZONTAL */}

                    {horizontalLines.map((y) => (

                        <line
                            key={`horizontal-${y}`}
                            x1="0"
                            y1={y}
                            x2={workWidth}
                            y2={y}
                            stroke="#26394f"
                            strokeWidth="0.18"
                            vectorEffect="non-scaling-stroke"
                        />

                    ))}

                    {/* BORDE DEL AREA */}

                    <rect
                        x="0"
                        y="0"
                        width={workWidth}
                        height={workHeight}
                        fill="none"
                        stroke="#6684a9"
                        strokeWidth="0.55"
                        vectorEffect="non-scaling-stroke"
                    />

                    {/* ORIGEN DE MAQUINA */}

                    <circle
                        cx="0"
                        cy={workHeight}
                        r="1.2"
                        fill="#41d69d"
                        vectorEffect="non-scaling-stroke"
                    />

                    {/* TRAYECTORIAS */}
                    {/* {fits && paths.map((path) => { */}
                    {paths.map((path) => {

                        const points = path.points.map((point) => {

                            const x =
                                originX + point.x * scale;

                            // Invertimos Y para representar
                            // correctamente las coordenadas CNC.

                            const y =
                                workHeight - (originY + point.y * scale);

                            return `${x.toFixed(4)},${y.toFixed(4)}`;

                        }).join(" ");

                        const firstPoint = path.points[0];

                        const firstX =
                            originX + firstPoint.x * scale;

                        const firstY =
                            workHeight - (originY + firstPoint.y * scale);

                        return (

                            <g key={path.id}>

                                <polyline
                                    points={points}
                                    fill="none"
                                    // stroke="#6da8ff"
                                    stroke={fits ? "#6da8ff" : "#ff777f"}
                                    strokeWidth="0.65"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    vectorEffect="non-scaling-stroke"
                                />

                                <circle
                                    cx={firstX}
                                    cy={firstY}
                                    r="0.8"
                                    fill="#42d69d"
                                    vectorEffect="non-scaling-stroke"
                                />

                            </g>

                        );

                    })}

                    {/* ==========================================
                            TRAYECTORIAS YA EJECUTADAS
                        ========================================== */}

                    {simulation?.completedSegments.map((segment, index) => (

                        <line
                            key={`completed-${index}`}
                            x1={segment.from.x}
                            y1={workHeight - segment.from.y}
                            x2={segment.to.x}
                            y2={workHeight - segment.to.y}
                            stroke="#42D69D"
                            strokeWidth="1.05"
                            strokeLinecap="round"
                            vectorEffect="non-scaling-stroke"
                        />

                    ))}

                    {/* ==========================================
                                MOVIMIENTO EN CURSO
                        ========================================== */}

                    {/* {simulation?.activeMove?.draw && (

                        <line
                            x1={simulation.activeMove.from.x}
                            y1={
                                workHeight - simulation.activeMove.from.y
                            }
                            x2={simulation.position.x}
                            y2={
                                workHeight - simulation.position.y
                            }
                            stroke="#F4C76B"
                            strokeWidth="1.25"
                            strokeLinecap="round"
                            vectorEffect="non-scaling-stroke"
                        />

                    )} */}

                    {/* ==========================================
                            POSICION ACTUAL DEL LAPIZ
                        ========================================== */}

                    {simulation && simulation.status !== "IDLE" && (

                        <g>

                            <circle
                                cx={simulation.position.x}
                                cy={workHeight - simulation.position.y}
                                r="1.35"
                                fill="#F4C76B"
                                stroke="#ffffff"
                                strokeWidth="0.2"
                                vectorEffect="non-scaling-stroke"
                            />

                            <circle
                                cx={simulation.position.x}
                                cy={workHeight - simulation.position.y}
                                r="2.4"
                                fill="none"
                                stroke="#F4C76B"
                                strokeWidth="0.35"
                                opacity="0.7"
                                vectorEffect="non-scaling-stroke"
                            />

                        </g>

                    )}

                </svg>

                {!paths.length && (

                    <div className="work-area-empty">
                        <span>AREA DE TRABAJO VACIA</span>
                        <p>Cargá un archivo SVG para visualizar su trayectoria.</p>
                    </div>

                )}

            </div>

            <div className="work-area-legend">

                <span>
                    <i className="legend-line"></i>
                    Trayectoria de dibujo
                </span>

                <span>
                    <i className="legend-origin"></i>
                    Origen X0 Y0
                </span>

            </div>

            {!fits && paths.length > 0 && (

                <div className="work-area-warning">
                    El dibujo excede los limites del area de trabajo.
                </div>

            )}

        </div>

    );

}