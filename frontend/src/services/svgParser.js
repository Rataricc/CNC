
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

// ==========================================
// LIMITES DE PROCESAMIENTO
// ==========================================

const MAX_FILE_SIZE = 2 * 1024 * 1024;
const MAX_GEOMETRIES = 250;
const MAX_POINTS = 20000;
const MAX_SEGMENTS_PER_PATH = 1000;

// ==========================================
// GEOMETRIAS SOPORTADAS
// ==========================================

const SUPPORTED_GEOMETRIES = new Set([
    "path",
    "line",
    "polyline",
    "polygon",
    "rect",
    "circle",
    "ellipse",
]);

// Atributos que permitimos copiar al SVG temporal.

const GEOMETRY_ATTRIBUTES = {
    path: ["d"],

    line: ["x1", "y1", "x2", "y2"],

    polyline: ["points"],
    polygon: ["points"],

    rect: ["x", "y", "width", "height", "rx", "ry"],

    circle: ["cx", "cy", "r"],

    ellipse: ["cx", "cy", "rx", "ry"],
};

// Elementos que no queremos interpretar.

const IGNORED_ELEMENTS = new Set([
    "defs",
    "clipPath",
    "mask",
    "pattern",
    "marker",
    "symbol",
    "metadata",
    "title",
    "desc",
    "style",
    "script",
    "foreignObject",
    "use",
    "image",
    "text",
    "tspan",
    "textPath",
]);

// ==========================================
// DETECTAR TRANSFORMACIONES
// ==========================================

function getTransform(element) {

    const attributeTransform =
        element.getAttribute("transform");

    if (attributeTransform) {
        return attributeTransform;
    }

    const style = element.getAttribute("style") || "";

    const match = style.match(
        /(?:^|;)\s*transform\s*:\s*([^;]+)/i
    );

    return match ? match[1].trim() : "";

}

// ==========================================
// DETECTAR ELEMENTOS OCULTOS
// ==========================================

function isHidden(element) {

    const style = element.getAttribute("style") || "";

    const display = element.getAttribute("display") || "";
    const visibility = element.getAttribute("visibility") || "";

    return (
        display.trim() === "none" ||
        visibility.trim() === "hidden" ||
        /display\s*:\s*none/i.test(style) ||
        /visibility\s*:\s*hidden/i.test(style) ||
        /opacity\s*:\s*0(?:\s|;|$)/i.test(style)
    );

}

// ==========================================
// CONSTRUIR SVG TEMPORAL SEGURO
// ==========================================

function copyGeometry(source, parent, geometries, warnings) {

    const tag = source.localName;

    if (IGNORED_ELEMENTS.has(tag)) {

        if (
            ["image", "use", "text"].includes(tag)
        ) {

            warnings.add(
                `Se omitio un elemento no soportado: ${tag}`
            );

        }

        return;

    }

    if (isHidden(source)) {
        return;
    }

    if (tag === "svg") {

        throw new Error(
            "No se admiten SVG anidados en esta primera version."
        );

    }

    const transform = getTransform(source);

    // ----------------------------------------
    // GEOMETRIA
    // ----------------------------------------

    if (SUPPORTED_GEOMETRIES.has(tag)) {

        if (geometries.length >= MAX_GEOMETRIES) {

            throw new Error(
                "El dibujo supera el limite de 250 geometrías."
            );

        }

        if (tag === "path") {

            const d = source.getAttribute("d") || "";

            if (!d.trim()) return;

            // Evitamos unir accidentalmente subtrazados
            // independientes en una misma trayectoria.

            const moveCommands = d.match(/[Mm]/g) || [];

            if (moveCommands.length > 1) {

                throw new Error(
                    "Un elemento PATH contiene varios subtrazados. " +
                    "Separalos en elementos PATH independientes antes de importar."
                );

            }

        }

        const geometry = document.createElementNS(
            SVG_NAMESPACE,
            tag
        );

        const allowedAttributes =
            GEOMETRY_ATTRIBUTES[tag] || [];

        allowedAttributes.forEach((attribute) => {

            if (source.hasAttribute(attribute)) {

                geometry.setAttribute(
                    attribute,
                    source.getAttribute(attribute)
                );

            }

        });

        if (transform) {

            geometry.setAttribute(
                "transform",
                transform
            );

        }

        geometry.setAttribute("fill", "none");
        geometry.setAttribute("stroke", "#000000");

        parent.appendChild(geometry);

        geometries.push({
            element: geometry,
            tag,
        });

        return;

    }

    // ----------------------------------------
    // CONTENEDORES / GRUPOS
    // ----------------------------------------

    if (tag === "style") {
        return;
    }

    const group = document.createElementNS(
        SVG_NAMESPACE,
        "g"
    );

    if (transform) {

        group.setAttribute(
            "transform",
            transform
        );

    }

    parent.appendChild(group);

    Array.from(source.children).forEach((child) => {

        copyGeometry(
            child,
            group,
            geometries,
            warnings
        );

    });

}

// ==========================================
// CALCULAR PUNTOS DE UNA GEOMETRIA
// ==========================================

function sampleGeometry(geometry) {

    const element = geometry.element;

    if (
        typeof element.getTotalLength !== "function" ||
        typeof element.getPointAtLength !== "function"
    ) {

        throw new Error(
            `El navegador no puede procesar la geometria ${geometry.tag}.`
        );

    }

    const totalLength = element.getTotalLength();

    if (!Number.isFinite(totalLength) || totalLength <= 0) {
        return null;
    }

    const segmentCount = Math.max(
        2,
        Math.min(
            MAX_SEGMENTS_PER_PATH,
            Math.ceil(totalLength / 2)
        )
    );

    const matrix = element.getCTM();

    if (!matrix) {

        throw new Error(
            "No se pudo obtener la transformacion geometrica."
        );

    }

    const points = [];

    const svgRoot = element.ownerSVGElement;

    for (let i = 0; i <= segmentCount; i++) {

        const distance =
            totalLength * (i / segmentCount);

        const localPoint =
            element.getPointAtLength(distance);

        const svgPoint = svgRoot.createSVGPoint();

        svgPoint.x = localPoint.x;
        svgPoint.y = localPoint.y;

        const transformedPoint =
            svgPoint.matrixTransform(matrix);

        if (
            !Number.isFinite(transformedPoint.x) ||
            !Number.isFinite(transformedPoint.y)
        ) {

            throw new Error(
                "El dibujo contiene coordenadas invalidas."
            );

        }

        points.push({
            x: transformedPoint.x,
            y: transformedPoint.y,
        });

    }

    return {
        points,
        closed: (
            geometry.tag === "rect" ||
            geometry.tag === "circle" ||
            geometry.tag === "ellipse" ||
            geometry.tag === "polygon" ||
            (
                geometry.tag === "path" &&
                /[zZ]/.test(element.getAttribute("d") || "")
            )
        ),
    };

}

// ==========================================
// PROCESAR ARCHIVO SVG
// ==========================================

export function parseSvgText(svgText) {

    if (
        typeof svgText !== "string" ||
        !svgText.trim()
    ) {

        throw new Error(
            "El archivo SVG esta vacio."
        );

    }

    if (
        new Blob([svgText]).size > MAX_FILE_SIZE
    ) {

        throw new Error(
            "El archivo supera el limite de 2 MB."
        );

    }

    // ----------------------------------------
    // PARSEAR XML
    // ----------------------------------------

    const parser = new DOMParser();

    const xmlDocument = parser.parseFromString(
        svgText,
        "image/svg+xml"
    );

    if (
        xmlDocument.querySelector("parsererror")
    ) {

        throw new Error(
            "El archivo contiene XML invalido."
        );

    }

    const root = xmlDocument.documentElement;

    if (
        root.localName !== "svg" ||
        (
            root.namespaceURI &&
            root.namespaceURI !== SVG_NAMESPACE
        )
    ) {

        throw new Error(
            "El archivo seleccionado no es un SVG valido."
        );

    }

    // Detectar transformaciones CSS externas
    // que nuestra primera version no interpreta.

    const styles = Array.from(
        root.querySelectorAll("style")
    );

    const hasCssTransforms = styles.some((style) => {

        return /transform\s*:/i.test(
            style.textContent || ""
        );

    });

    if (hasCssTransforms) {

        throw new Error(
            "El SVG contiene transformaciones CSS. " +
            "Exportalo como SVG simplificado antes de importarlo."
        );

    }

    // ----------------------------------------
    // CREAR SVG TEMPORAL
    // ----------------------------------------

    const measureSvg = document.createElementNS(
        SVG_NAMESPACE,
        "svg"
    );

    measureSvg.setAttribute("width", "1000");
    measureSvg.setAttribute("height", "1000");

    measureSvg.style.position = "fixed";
    measureSvg.style.left = "-10000px";
    measureSvg.style.top = "-10000px";
    measureSvg.style.width = "1000px";
    measureSvg.style.height = "1000px";
    measureSvg.style.visibility = "hidden";
    measureSvg.style.pointerEvents = "none";

    const rootGroup = document.createElementNS(
        SVG_NAMESPACE,
        "g"
    );

    const rootTransform = getTransform(root);

    if (rootTransform) {

        rootGroup.setAttribute(
            "transform",
            rootTransform
        );

    }

    measureSvg.appendChild(rootGroup);

    document.body.appendChild(measureSvg);

    // ----------------------------------------
    // COPIAR GEOMETRIAS PERMITIDAS
    // ----------------------------------------

    const geometries = [];
    const warnings = new Set();

    let rawPaths = [];

    try {

        Array.from(root.children).forEach((child) => {

            copyGeometry(
                child,
                rootGroup,
                geometries,
                warnings
            );

        });

        if (geometries.length === 0) {

            throw new Error(
                "No se encontraron geometrías compatibles en el SVG."
            );

        }

        // ----------------------------------------
        // MUESTREAR GEOMETRIAS
        // ----------------------------------------

        let totalPoints = 0;

        geometries.forEach((geometry, index) => {

            const sampled = sampleGeometry(geometry);

            if (!sampled) return;

            totalPoints += sampled.points.length;

            if (totalPoints > MAX_POINTS) {

                throw new Error(
                    "El dibujo supera el limite de 20.000 puntos."
                );

            }

            rawPaths.push({

                id: `path-${index + 1}`,

                type: geometry.tag,

                points: sampled.points,

                closed: sampled.closed,

            });

        });

        if (rawPaths.length === 0) {

            throw new Error(
                "No se pudieron obtener puntos del dibujo."
            );

        }

    } finally {

        // Siempre eliminamos el SVG temporal.

        measureSvg.remove();

    }

    // ----------------------------------------
    // CALCULAR LIMITES DEL DIBUJO
    // ----------------------------------------

    const allPoints = rawPaths.flatMap(
        (path) => path.points
    );

    const minX = Math.min(
        ...allPoints.map((point) => point.x)
    );

    const maxX = Math.max(
        ...allPoints.map((point) => point.x)
    );

    const minY = Math.min(
        ...allPoints.map((point) => point.y)
    );

    const maxY = Math.max(
        ...allPoints.map((point) => point.y)
    );

    const width = maxX - minX;
    const height = maxY - minY;

    if (
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        Math.max(width, height) <= 0
    ) {

        throw new Error(
            "El dibujo no tiene dimensiones validas."
        );

    }

    // ----------------------------------------
    // NORMALIZAR COORDENADAS
    // ----------------------------------------

    const paths = rawPaths.map((path) => {

        const points = path.points.map((point) => ({

            // X aumenta hacia la derecha.

            x: point.x - minX,

            // Invertimos Y para utilizar
            // coordenadas cartesianas CNC.

            y: maxY - point.y,

        }));

        return {
            ...path,
            points,
        };

    });

    // ----------------------------------------
    // CALCULAR ESTADISTICAS
    // ----------------------------------------

    const segmentCount = paths.reduce(
        (total, path) => total + path.points.length - 1,
        0
    );

    const pathLength = paths.reduce(
        (total, path) => {

            let length = 0;

            for (let i = 1; i < path.points.length; i++) {

                const previous = path.points[i - 1];
                const current = path.points[i];

                length += Math.hypot(
                    current.x - previous.x,
                    current.y - previous.y
                );

            }

            return total + length;

        },
        0
    );

    if (warnings.size > 0) {

        warnings.add(
            "La previsualizacion utiliza geometria, no estilos visuales del SVG."
        );

    }

    // ----------------------------------------
    // RESULTADO
    // ----------------------------------------

    return {

        paths,

        bounds: {
            width,
            height,
            minX,
            minY,
            maxX,
            maxY,
        },

        statistics: {
            geometryCount: paths.length,
            pointCount: paths.reduce(
                (total, path) => total + path.points.length,
                0
            ),
            segmentCount,
            sourcePathLength: pathLength,
        },

        warnings: Array.from(warnings),

    };

}