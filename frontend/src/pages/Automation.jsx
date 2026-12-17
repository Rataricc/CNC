//import { useMemo, useRef, useState } from "react";

import {
    useMemo,
    useRef,
    useState,
    useEffect,
} from "react";


import {
    Upload,
    FileImage,
    Trash2,
    Ruler,
    Move,
    Route,
    Layers3,
    AlertCircle,
    CheckCircle2,
    Info,
    FileCode,
    Settings2,
    Maximize2,

    Download,
    Gauge,
    Clock,
    Code2,
} from "lucide-react";

import { parseSvgText } from "../services/svgParser";

import WorkArea from "../components/automation/WorkArea";

import { generateGCode } from "../services/gcodeGenerator";

import JobConsole from "../components/automation/JobConsole";

import { parseGCode } from "../services/gcodeParser";

import { useJobManager } from "../hooks/useJobManager";

import { planMotion } from "../services/motionPlanner";


export default function Automation() {

    const fileInputRef = useRef(null);

    // ==========================================
    // ESTADOS DEL IMPORTADOR
    // ==========================================

    const [drawing, setDrawing] = useState(null);

    const [fileName, setFileName] = useState("");

    const [error, setError] = useState("");

    const [warnings, setWarnings] = useState([]);

    const [loading, setLoading] = useState(false);

    // ==========================================
    // CONFIGURACION DEL AREA VIRTUAL
    // ==========================================

    const [workWidth, setWorkWidth] = useState(100);

    const [workHeight, setWorkHeight] = useState(100);

    // ==========================================
    // CONFIGURACION DEL DIBUJO
    // ==========================================

    const [drawingSize, setDrawingSize] = useState(60);

    const [originX, setOriginX] = useState(10);

    const [originY, setOriginY] = useState(10);

    // ==========================================
    // CONFIGURACION DE G-CODE
    // ==========================================

    const [feedRate, setFeedRate] = useState(300);

    const [rapidRate, setRapidRate] = useState(600);

    // ==========================================
    // JOB MANAGER
    // ==========================================

    const {
        jobState,
        simulationSpeed,
        setSimulationSpeed,

        loadJob,
        start,
        pause,
        stop,
        step,
        reset,

    } = useJobManager();

    // Error de validacion del trabajo

    const [prepareError, setPrepareError] = useState("");

    // ==========================================
    // IMPORTAR ARCHIVO
    // ==========================================

    async function handleFileChange(event) {

        const file = event.target.files?.[0];

        if (!file) return;

        setError("");
        setWarnings([]);
        setLoading(true);

        setDrawing(null);
        setFileName("");

        try {

            if (!file.name.toLowerCase().endsWith(".svg")) {

                throw new Error(
                    "Por ahora solamente aceptamos archivos SVG."
                );

            }

            if (file.size > 2 * 1024 * 1024) {

                throw new Error(
                    "El archivo supera el limite de 2 MB."
                );

            }

            const svgText = await file.text();

            // Ejecutamos nuestro procesador geometrico.

            const result = parseSvgText(svgText);

            setDrawing(result);

            setFileName(file.name);

            setWarnings(result.warnings);

        } catch (error) {

            setError(error.message);

        } finally {

            setLoading(false);

            // Permitir volver a seleccionar el mismo archivo.

            event.target.value = "";

        }

    }

    // ==========================================
    // LIMPIAR ARCHIVO
    // ==========================================

    function clearDrawing() {

        setDrawing(null);

        setFileName("");

        setError("");

        setWarnings([]);

    }

    // ==========================================
    // CALCULOS DE ESCALA Y POSICION
    // ==========================================

    // const dimensions = useMemo(() => {

    //     if (!drawing) return null;

    //     const maxDimension = Math.max(
    //         drawing.bounds.width,
    //         drawing.bounds.height
    //     );

    //     if (maxDimension <= 0) return null;

    //     const scale = drawingSize / maxDimension;

    //     const width =
    //         drawing.bounds.width * scale;

    //     const height =
    //         drawing.bounds.height * scale;

    //     const maxX = originX + width;
    //     const maxY = originY + height;

    //     const fits = (

    //         Number.isFinite(scale) &&
    //         scale > 0 &&

    //         originX >= 0 &&
    //         originY >= 0 &&

    //         maxX <= workWidth &&
    //         maxY <= workHeight

    //     );

    //     const paths = drawing.paths.map((path) => ({

    //         ...path,

    //         points: path.points.map((point) => ({

    //             x: originX + point.x * scale,

    //             y: originY + point.y * scale,

    //         })),

    //     }));


    //     // ==========================================
    //     // VALIDAR Y PREPARAR TRABAJO
    //     // ==========================================

    //     return {

    //         scale,
    //         width,
    //         height,
    //         fits,
    //         paths,

    //         sourceWidth: drawing.bounds.width,
    //         sourceHeight: drawing.bounds.height,

    //     };

    // }, [
    //     drawing,
    //     drawingSize,
    //     originX,
    //     originY,
    //     workWidth,
    //     workHeight,
    // ]);


    // ==========================================
    // CALCULOS DE ESCALA Y POSICION
    // ==========================================

    const dimensions = useMemo(() => {

        if (!drawing) return null;

        const maxDimension = Math.max(
            drawing.bounds.width,
            drawing.bounds.height
        );

        if (
            !Number.isFinite(maxDimension) ||
            maxDimension <= 0 ||
            !Number.isFinite(drawingSize) ||
            drawingSize <= 0 ||
            !Number.isFinite(originX) ||
            !Number.isFinite(originY)
        ) {
            return null;
        }

        const scale = drawingSize / maxDimension;

        const width =
            drawing.bounds.width * scale;

        const height =
            drawing.bounds.height * scale;

        const maxX = originX + width;
        const maxY = originY + height;

        const fits = (

            scale > 0 &&

            originX >= 0 &&
            originY >= 0 &&

            Number.isFinite(workWidth) &&
            Number.isFinite(workHeight) &&

            maxX <= workWidth &&
            maxY <= workHeight

        );

        const paths = drawing.paths.map((path) => ({

            ...path,

            points: path.points.map((point) => ({

                x: originX + point.x * scale,

                y: originY + point.y * scale,

            })),

        }));

        return {

            scale,
            width,
            height,
            fits,
            paths,

            sourceWidth: drawing.bounds.width,
            sourceHeight: drawing.bounds.height,

        };

    }, [
        drawing,
        drawingSize,
        originX,
        originY,
        workWidth,
        workHeight,
    ]);


    // ==========================================
    // LONGITUD DE TRAYECTORIA EN MM
    // ==========================================

    const estimatedLength = useMemo(() => {

        if (!dimensions || !drawing) return 0;

        return (
            drawing.statistics.sourcePathLength *
            dimensions.scale
        );

    }, [dimensions, drawing]);

    // ==========================================
    // VALIDACION DE CONFIGURACION
    // ==========================================

    const validConfiguration = (

        Number.isFinite(workWidth) &&
        Number.isFinite(workHeight) &&
        Number.isFinite(drawingSize) &&
        Number.isFinite(originX) &&
        Number.isFinite(originY) &&

        workWidth > 0 &&
        workWidth <= 500 &&

        workHeight > 0 &&
        workHeight <= 500 &&

        drawingSize > 0 &&

        originX >= 0 &&
        originY >= 0

    );

    // ==========================================
    // VALIDAR PREVISUALIZACION
    // ==========================================

    // const canGeneratePreview = (

    //     drawing &&
    //     dimensions &&
    //     dimensions.fits &&
    //     validConfiguration

    // );
    const canGeneratePreview = Boolean(

        drawing &&
        dimensions &&
        dimensions.fits &&
        validConfiguration

    );

    // ==========================================
    // VALIDACION DE VELOCIDADES
    // ==========================================

    const validRates = (

        Number.isFinite(feedRate) &&
        feedRate >= 1 &&
        feedRate <= 5000 &&

        Number.isFinite(rapidRate) &&
        rapidRate >= 1 &&
        rapidRate <= 10000

    );

    const canGenerateGCode = Boolean(
        canGeneratePreview && validRates
    );


    // ==========================================
    // GENERACION DE G-CODE
    // ==========================================

    const gcodeResult = useMemo(() => {

        if (!canGenerateGCode) {
            return null;
        }

        try {

            return generateGCode({

                paths: dimensions.paths,

                workWidth,

                workHeight,

                feedRate,

                rapidRate,

            });

        } catch (error) {

            return {
                error: error.message,
            };

        }

    }, [
        canGenerateGCode,
        dimensions,
        workWidth,
        workHeight,
        feedRate,
        rapidRate,
    ]);


    // ==========================================
    // VALIDAR Y PREPARAR TRABAJO
    // ==========================================

    // function handlePrepareJob() {

    //     setPrepareError("");

    //     if (
    //         !canGenerateGCode ||
    //         !gcodeResult ||
    //         gcodeResult.error
    //     ) {

    //         setPrepareError(
    //             "Primero debes generar un G-code valido."
    //         );

    //         return;

    //     }

    //     try {

    //         const parsedJob = parseGCode(

    //             gcodeResult.gcode,

    //             {
    //                 workWidth,
    //                 workHeight,
    //                 rapidRate,
    //             }

    //         );

    //         loadJob(
    //             parsedJob,
    //             gcodeResult.gcode
    //         );

    //     } catch (error) {

    //         setPrepareError(error.message);

    //     }

    // }

    function handlePrepareJob() {

        setPrepareError("");

        if (
            !canGenerateGCode ||
            !gcodeResult ||
            gcodeResult.error
        ) {

            setPrepareError(
                "Primero debes generar un G-code valido."
            );

            return;

        }

        try {

            // ========================================
            // PASO 1: INTERPRETAR G-CODE
            // ========================================

            const parsedJob = parseGCode(

                gcodeResult.gcode,

                {
                    workWidth,
                    workHeight,
                    rapidRate,
                }

            );

            // ========================================
            // PASO 2: PLANIFICAR MOVIMIENTOS
            // ========================================

            // const plannedJob = planMotion(

            //     parsedJob,

            //     {
            //         workWidth,
            //         workHeight,

            //         maxFeedRate: 5000,
            //         maxRapidRate: 10000,

            //     }

            // );

            const plannedJob = planMotion(

                parsedJob,

                {
                    workWidth,
                    workHeight,

                    maxFeedRate: 5000,
                    maxRapidRate: 10000,

                    // Resolucion de prueba.
                    // NO representa la calibracion real de la CNC.

                    virtualStepsPerMmX: 10,
                    virtualStepsPerMmY: 10,

                }

            );

            // ========================================
            // PASO 3: CARGAR TRABAJO
            // ========================================

            loadJob(
                plannedJob,
                gcodeResult.gcode
            );

        } catch (error) {

            setPrepareError(error.message);

        }

    }

    // ==========================================
    // COMPROBAR SI EL TRABAJO SIGUE ACTUALIZADO
    // ==========================================

    /*
        Ejemplos: 
            - Si el G-code actual coincide con el trabajo preparado, devuelve true.
            - Si modificamos el dibujo y cambia el G-code, devuelve false.
            - Si todavía no preparamos nada, devuelve false.
    */

    const isPrepared = Boolean(

        gcodeResult?.gcode &&

        jobState.sourceGCode === gcodeResult.gcode

    );

    // ==========================================
    // DETECTAR CAMBIOS DURANTE LA SIMULACION
    // ==========================================

    useEffect(() => {

        if (
            jobState.status === "RUNNING" &&
            jobState.sourceGCode !== gcodeResult?.gcode
        ) {

            pause();

        }

    }, [
        jobState.status,
        jobState.sourceGCode,
        gcodeResult?.gcode,
        pause,
    ]);

    // ==========================================
    // DESCARGAR ARCHIVO G-CODE
    // ==========================================

    function handleDownloadGCode() {

        if (
            !gcodeResult ||
            gcodeResult.error
        ) {

            return;

        }

        const blob = new Blob(
            [gcodeResult.gcode],
            {
                type: "text/plain;charset=utf-8",
            }
        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        const baseName = fileName
            ? fileName.replace(/\.svg$/i, "")
            : "cnc-job";

        link.href = url;

        link.download = `${baseName}.gcode`;

        document.body.appendChild(link);

        link.click();

        link.remove();

        setTimeout(() => {
            URL.revokeObjectURL(url);
        }, 1000);

    }


    // ==========================================
    // INTERFAZ
    // ==========================================

    return (

        <div className="automation-page">

            {/* HEADER */}

            <section className="automation-header">

                <div>

                    <div className="automation-eyebrow">
                        <Route size={15} />
                        CNC LAB / AUTOMATIZACION
                    </div>

                    <h1>
                        Automatic <span>Drawing.</span>
                    </h1>

                    <p>
                        Importá diseños vectoriales y prepará trayectorias
                        para nuestra máquina CNC.
                    </p>

                </div>

                <div className="automation-version">
                    <Layers3 size={16} />
                    SVG PROCESSOR V1
                </div>

            </section>

            {/* ESTADO DE DESARROLLO */}

            <div className="automation-info">

                <Info size={18} />

                <div>

                    <strong>Modo de simulacion</strong>

                    <p>
                        Estamos trabajando con una superficie virtual.
                        Todavia no se envian movimientos al ESP32.
                    </p>

                </div>

            </div>

            {/* CONTENIDO PRINCIPAL */}

            <div className="automation-layout">

                {/* COLUMNA IZQUIERDA */}

                <div className="automation-sidebar">

                    {/* IMPORTADOR */}

                    <section className="automation-panel">

                        <div className="automation-section-heading">

                            <div>
                                <span className="eyebrow">01 / IMPORTACION</span>
                                <h2>Cargar dibujo</h2>
                            </div>

                            <FileImage size={21} />

                        </div>

                        <div className="file-uploader">

                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".svg,image/svg+xml"
                                onChange={handleFileChange}
                                hidden
                            />

                            <div className="upload-icon">
                                <Upload size={25} />
                            </div>

                            <strong>Importar archivo SVG</strong>

                            <span>
                                Seleccioná un dibujo vectorial desde tu dispositivo.
                            </span>

                            <button
                                type="button"
                                className="upload-button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={loading}
                            >

                                <Upload size={16} />

                                {loading
                                    ? "Procesando..."
                                    : "Seleccionar SVG"
                                }

                            </button>

                            <small>Formato SVG · Máximo 2 MB</small>

                        </div>

                        {error && (

                            <div className="automation-error">

                                <AlertCircle size={18} />

                                <span>{error}</span>

                            </div>

                        )}

                        {drawing && (

                            <div className="uploaded-file">

                                <div className="uploaded-file-icon">
                                    <FileCode size={20} />
                                </div>

                                <div className="uploaded-file-info">

                                    <strong>{fileName}</strong>

                                    <span>
                                        {drawing.statistics.geometryCount} geometrías detectadas
                                    </span>

                                </div>

                                <button
                                    type="button"
                                    onClick={clearDrawing}
                                    title="Eliminar dibujo"
                                    aria-label="Eliminar dibujo"
                                    className="icon-button"
                                >
                                    <Trash2 size={17} />
                                </button>

                            </div>

                        )}

                    </section>

                    {/* CONFIGURACION AREA */}

                    <section className="automation-panel">

                        <div className="automation-section-heading">

                            <div>
                                <span className="eyebrow">02 / CONFIGURACION</span>
                                <h2>Área de trabajo</h2>
                            </div>

                            <Ruler size={21} />

                        </div>

                        <div className="automation-fields">

                            <div className="automation-field">

                                <label htmlFor="work-width">
                                    Ancho virtual (mm)
                                </label>

                                <input
                                    id="work-width"
                                    type="number"
                                    min="1"
                                    max="500"
                                    step="1"
                                    value={workWidth}
                                    onChange={(event) => {
                                        setWorkWidth(event.target.value === ""
                                            ? ""
                                            : Number(event.target.value));
                                    }}
                                />

                            </div>

                            <div className="automation-field">

                                <label htmlFor="work-height">
                                    Alto virtual (mm)
                                </label>

                                <input
                                    id="work-height"
                                    type="number"
                                    min="1"
                                    max="500"
                                    step="1"
                                    value={workHeight}
                                    onChange={(event) => {
                                        setWorkHeight(event.target.value === ""
                                            ? ""
                                            : Number(event.target.value));
                                    }}
                                />

                            </div>

                        </div>

                        <p className="automation-field-hint">
                            Son dimensiones de simulación, no de la máquina real.
                        </p>

                    </section>

                    {/* CONFIGURACION DIBUJO */}

                    <section className="automation-panel">

                        <div className="automation-section-heading">

                            <div>
                                <span className="eyebrow">03 / POSICIONAMIENTO</span>
                                <h2>Ajustar dibujo</h2>
                            </div>

                            <Settings2 size={21} />

                        </div>

                        <div className="automation-fields">

                            <div className="automation-field">

                                <label htmlFor="drawing-size">
                                    Tamaño máximo (mm)
                                </label>

                                <input
                                    id="drawing-size"
                                    type="number"
                                    min="0.1"
                                    step="1"
                                    value={drawingSize}
                                    onChange={(event) => {
                                        setDrawingSize(event.target.value === ""
                                            ? ""
                                            : Number(event.target.value));
                                    }}
                                />

                            </div>

                            <div className="automation-field">

                                <label htmlFor="origin-x">
                                    Posición inicial X (mm)
                                </label>

                                <input
                                    id="origin-x"
                                    type="number"
                                    step="1"
                                    value={originX}
                                    onChange={(event) => {
                                        setOriginX(event.target.value === ""
                                            ? ""
                                            : Number(event.target.value));
                                    }}
                                />

                            </div>

                            <div className="automation-field">

                                <label htmlFor="origin-y">
                                    Posición inicial Y (mm)
                                </label>

                                <input
                                    id="origin-y"
                                    type="number"
                                    step="1"
                                    value={originY}
                                    onChange={(event) => {
                                        setOriginY(event.target.value === ""
                                            ? ""
                                            : Number(event.target.value));
                                    }}
                                />

                            </div>

                        </div>

                        <div className="automation-scale-info">

                            <Maximize2 size={16} />

                            <span>
                                {dimensions
                                    ? `Dimensiones finales: ${dimensions.width.toFixed(2)} × ${dimensions.height.toFixed(2)} mm`
                                    : "Esperando dibujo..."}
                            </span>

                        </div>

                    </section>

                </div>

                {/* COLUMNA DERECHA */}

                <div className="automation-preview-column">

                    <section className="automation-panel preview-panel">

                        <div className="automation-section-heading">

                            <div>
                                <span className="eyebrow">04 / PREVISUALIZACION</span>
                                <h2>Mesa de trabajo</h2>
                            </div>

                            <span className="virtual-badge">
                                VIRTUAL
                            </span>

                        </div>

                        {/* <WorkArea
                            workWidth={validConfiguration ? workWidth : 100}
                            workHeight={validConfiguration ? workHeight : 100}
                            paths={drawing ? dimensions?.paths || [] : []}
                            originX={originX}
                            originY={originY}
                            scale={dimensions?.scale || 1}
                            fits={Boolean(canGeneratePreview)}
                        /> */}

                        <WorkArea
                            workWidth={validConfiguration ? workWidth : 100}
                            workHeight={validConfiguration ? workHeight : 100}
                            paths={drawing ? dimensions?.paths || [] : []}
                            originX={originX}
                            originY={originY}
                            scale={dimensions?.scale || 1}
                            fits={Boolean(canGeneratePreview)}
                            simulation={isPrepared ? jobState : null}
                        />

                        {drawing && dimensions && (

                            <div className={`preview-validation ${dimensions.fits && validConfiguration ? "valid" : "invalid"}`}>

                                {dimensions.fits && validConfiguration ? (

                                    <>
                                        <CheckCircle2 size={18} />
                                        El dibujo está dentro de los límites virtuales.
                                    </>

                                ) : (

                                    <>
                                        <AlertCircle size={18} />
                                        Revisá la escala, el origen o las dimensiones.
                                    </>

                                )}

                            </div>

                        )}

                        {warnings.map((warning, index) => (

                            <div className="automation-warning" key={index}>
                                <Info size={16} />
                                {warning}
                            </div>

                        ))}


                        {/* ==========================================
                                        JOB MANAGER
                            ========================================== */}

                        <JobConsole

                            jobState={jobState}

                            isPrepared={isPrepared}

                            canPrepare={Boolean(
                                canGenerateGCode &&
                                gcodeResult &&
                                !gcodeResult.error
                            )}

                            prepareError={prepareError}

                            onPrepare={handlePrepareJob}

                            onStart={start}

                            onPause={pause}

                            onResume={start}

                            onStep={step}

                            onStop={stop}

                            onReset={reset}

                            simulationSpeed={simulationSpeed}

                            onSimulationSpeedChange={setSimulationSpeed}

                        />

                    </section>

                    {/* ESTADISTICAS */}

                    <section className="automation-panel">

                        <div className="automation-section-heading">

                            <div>
                                <span className="eyebrow">05 / ANALISIS</span>
                                <h2>Información del dibujo</h2>
                            </div>

                            <Layers3 size={21} />

                        </div>

                        {drawing && dimensions ? (

                            <div className="drawing-statistics">

                                <div className="drawing-stat">
                                    <span>Geometrías</span>
                                    <strong>
                                        {drawing.statistics.geometryCount}
                                    </strong>
                                </div>

                                <div className="drawing-stat">
                                    <span>Segmentos</span>
                                    <strong>
                                        {drawing.statistics.segmentCount}
                                    </strong>
                                </div>

                                <div className="drawing-stat">
                                    <span>Puntos</span>
                                    <strong>
                                        {drawing.statistics.pointCount}
                                    </strong>
                                </div>

                                <div className="drawing-stat">
                                    <span>Ancho</span>
                                    <strong>
                                        {dimensions.width.toFixed(2)} mm
                                    </strong>
                                </div>

                                <div className="drawing-stat">
                                    <span>Alto</span>
                                    <strong>
                                        {dimensions.height.toFixed(2)} mm
                                    </strong>
                                </div>

                                <div className="drawing-stat">
                                    <span>Distancia de trazado</span>
                                    <strong>
                                        {estimatedLength.toFixed(2)} mm
                                    </strong>
                                </div>

                            </div>

                        ) : (

                            <div className="statistics-empty">

                                <FileImage size={25} />

                                <p>
                                    Todavía no se importó ningún dibujo.
                                </p>

                                <span>
                                    Las estadísticas aparecerán después de procesar un SVG.
                                </span>

                            </div>

                        )}

                        {/* <div className="automation-footer-actions">

                            <button
                                type="button"
                                className="generate-disabled-button"
                                disabled
                            >

                                <FileCode size={17} />

                                Generar G-code

                                <span>Próxima etapa</span>

                            </button>

                        </div> */}


                        {/* ==========================================
                                        GENERADOR G-CODE
                            ========================================== */}

                        <section className="automation-panel gcode-panel">

                            <div className="automation-section-heading">

                                <div>
                                    <span className="eyebrow">06 / GENERACION</span>
                                    <h2>G-code Generator</h2>
                                </div>

                                <Code2 size={21} />

                            </div>

                            <p className="gcode-description">
                                Configurá las velocidades de planificación y generá
                                automáticamente las instrucciones para nuestra CNC.
                            </p>

                            {/* CONFIGURACION DE VELOCIDADES */}

                            <div className="automation-fields">

                                <div className="automation-field">

                                    <label htmlFor="feed-rate">
                                        <Gauge size={14} />
                                        Velocidad de dibujo (mm/min)
                                    </label>

                                    <input
                                        id="feed-rate"
                                        type="number"
                                        min="1"
                                        max="5000"
                                        value={feedRate}
                                        onChange={(event) => {

                                            setFeedRate(
                                                event.target.value === ""
                                                    ? ""
                                                    : Number(event.target.value)
                                            );

                                        }}
                                    />

                                </div>

                                <div className="automation-field">

                                    <label htmlFor="rapid-rate">
                                        <Gauge size={14} />
                                        Velocidad rápida (mm/min)
                                    </label>

                                    <input
                                        id="rapid-rate"
                                        type="number"
                                        min="1"
                                        max="10000"
                                        value={rapidRate}
                                        onChange={(event) => {

                                            setRapidRate(
                                                event.target.value === ""
                                                    ? ""
                                                    : Number(event.target.value)
                                            );

                                        }}
                                    />

                                </div>

                            </div>

                            <div className="gcode-profile-info">

                                <Info size={16} />

                                <span>
                                    M3 y M5 controlan el lápiz en nuestro perfil personalizado.
                                    Las velocidades todavía no están calibradas con los motores.
                                </span>

                            </div>

                            {/* RESULTADO */}

                            {gcodeResult?.error ? (

                                <div className="automation-error">

                                    <AlertCircle size={18} />

                                    <span>{gcodeResult.error}</span>

                                </div>

                            ) : gcodeResult ? (

                                <>

                                    {/* ESTADISTICAS GCODE */}

                                    <div className="gcode-stats">

                                        <div className="gcode-stat">
                                            <span>Trayectorias</span>
                                            <strong>
                                                {gcodeResult.statistics.pathCount}
                                            </strong>
                                        </div>

                                        <div className="gcode-stat">
                                            <span>Movimientos G1</span>
                                            <strong>
                                                {gcodeResult.statistics.drawingMoves}
                                            </strong>
                                        </div>

                                        <div className="gcode-stat">
                                            <span>Movimientos G0</span>
                                            <strong>
                                                {gcodeResult.statistics.rapidMoves}
                                            </strong>
                                        </div>

                                        <div className="gcode-stat">
                                            <span>Distancia de dibujo</span>
                                            <strong>
                                                {gcodeResult.statistics.cuttingLength.toFixed(2)} mm
                                            </strong>
                                        </div>

                                        <div className="gcode-stat">
                                            <span>Traslados entre trazados</span>
                                            <strong>
                                                {gcodeResult.statistics.travelLength.toFixed(2)} mm
                                            </strong>
                                        </div>

                                        <div className="gcode-stat">
                                            <span>Tiempo teórico</span>
                                            <strong>
                                                <Clock size={13} />
                                                {gcodeResult.statistics.formattedDuration}
                                            </strong>
                                        </div>

                                    </div>

                                    {/* VISUALIZACION DEL CODIGO */}

                                    <div className="gcode-code-header">

                                        <div>
                                            <FileCode size={16} />
                                            <span>CODIGO GENERADO</span>
                                        </div>

                                        <span>
                                            {gcodeResult.statistics.lineCount} líneas
                                        </span>

                                    </div>

                                    <textarea
                                        className="gcode-preview"
                                        value={gcodeResult.gcode}
                                        readOnly
                                        spellCheck={false}
                                        rows={15}
                                        aria-label="Previsualizacion del G-code generado"
                                    />

                                    {/* DESCARGA */}

                                    <div className="gcode-download-area">

                                        <button
                                            type="button"
                                            className="download-gcode-button"
                                            onClick={handleDownloadGCode}
                                        >

                                            <Download size={17} />

                                            Descargar archivo G-code

                                        </button>

                                        <span>
                                            {(gcodeResult.statistics.fileSize / 1024).toFixed(2)} KB
                                        </span>

                                    </div>

                                </>

                            ) : (

                                <div className="statistics-empty">

                                    <Code2 size={25} />

                                    <p>
                                        G-code todavía no disponible.
                                    </p>

                                    <span>
                                        Importá un SVG válido y verificá que entre en el área virtual.
                                    </span>

                                </div>

                            )}

                        </section>


                    </section>

                </div>

            </div>

        </div>

    );

}