package com.yusd.graphics;

import org.teavm.jso.JSByRef;
import org.teavm.jso.JSClass;
import org.teavm.jso.JSObject;

/** Only the drawing calls exercised by the shared artwork. Java computes the
 * geometry. The browser implementations live in web/canvas.js. */
public final class Drawing {
    private Drawing() {}

    public static final class Color {
        public static final int WHITE = -1, BLACK = 0xff000000, TRANSPARENT = 0;
        public static int argb(int a, int r, int g, int b) { return a << 24 | r << 16 | g << 8 | b; }
        public static int rgb(int r, int g, int b) { return argb(255, r, g, b); }
        public static int red(int n) { return n >>> 16 & 255; }
        public static int green(int n) { return n >>> 8 & 255; }
        public static int blue(int n) { return n & 255; }
    }

    @JSClass(name = "StudioPaint")
    public static class Paint implements JSObject {
        public static final int ANTI_ALIAS_FLAG = 1, SUBPIXEL_TEXT_FLAG = 2, FILTER_BITMAP_FLAG = 4, DITHER_FLAG = 8;
        public static final class Cap { public static final String ROUND = "round"; }
        public static final class Join { public static final String ROUND = "round"; }
        public static final class Style {
            public static final String FILL = "fill", STROKE = "stroke", FILL_AND_STROKE = "both";
        }

        @JSClass(transparent = true)
        public static class FontMetrics implements JSObject {
            public float ascent, descent;
        }

        public Paint() {}
        public Paint(int flags) {}
        public native void set(Paint paint);
        public native void setColor(int color);
        public native void setAlpha(int value);
        public native void setStrokeWidth(float width);
        public native float getStrokeWidth();
        public native void setStrokeJoin(String value);
        public native void setStrokeCap(String value);
        public native void setStyle(String style);
        public native void setShadowLayer(float radius, float x, float y, int color);
        public native void setTypeface(int weight);
        public native void setTextSize(float size);
        public native float getTextSize();
        public native float measureText(String text);
        public native FontMetrics getFontMetrics();
        public native void setShader(Shader shader);
        public native void setBlendMode(String mode);
        public native void setXfermode(PorterDuffXfermode mode);
    }

    public static final class Typeface {
        public static final int DEFAULT = 0;
        public static int create(int family, int weight, boolean italic) { return weight; }
    }

    @JSClass(name = "StudioPath")
    public static class Path implements JSObject {
        public static final class Direction { public static final int CW = 1; }
        public static final class FillType {
            public static final String EVEN_ODD = "evenodd", WINDING = "nonzero";
        }
        public Path() {}
        public native void rewind();
        public native void moveTo(float x, float y);
        public native void lineTo(float x, float y);
        public native void quadTo(float a, float b, float x, float y);
        public native void cubicTo(float a, float b, float c, float d, float x, float y);
        public native void set(Path other);
        public native void addPath(Path other);
        public native void addRoundRect(float x, float y, float r, float b, float rx, float ry, int direction);
        public native void setFillType(String type);
        public native void close();
    }

    @JSClass(name = "StudioMeasure")
    public static class PathMeasure implements JSObject {
        public PathMeasure() {}
        public PathMeasure(Path source, boolean close) {}
        public native void setPath(Path source, boolean close);
        public native float getLength();
        public native void getPosTan(float offset, @JSByRef float[] point, @JSByRef float[] tangent);
        public native boolean getSegment(float start, float end, Path destination, boolean move);
    }

    @JSClass(name = "StudioInterpolator")
    public static class PathInterpolator implements JSObject {
        public PathInterpolator(Path timing) {}
        public native float getInterpolation(float progress);
    }

    @JSClass(name = "StudioMatrix")
    public static class Matrix implements JSObject {
        public Matrix() {}
        public native void setScale(float x, float y);
        public native void postTranslate(float x, float y);
    }

    @JSClass(transparent = true)
    public static class Shader implements JSObject {
        public static final class TileMode { public static final int CLAMP = 0, DECAL = 1; }
        public native void setLocalMatrix(Matrix matrix);
    }

    @JSClass(name = "StudioLinear")
    public static class LinearGradient extends Shader {
        public LinearGradient(float x, float y, float x2, float y2, int first, int last, int mode) {}
        public LinearGradient(float x, float y, float x2, float y2, int[] colors, float[] stops, int mode) {}
    }

    @JSClass(name = "StudioRadial")
    public static class RadialGradient extends Shader {
        public RadialGradient(float x, float y, float radius, int[] colors, float[] stops, int mode) {}
    }

    @JSClass(name = "StudioTexture")
    public static class BitmapShader extends Shader {
        public BitmapShader(Bitmap tile, int x, int y) {}
    }

    @JSClass(name = "StudioBitmap")
    public static class Bitmap implements JSObject {
        public static final class Config { public static final int ARGB_8888 = 0, RGBA_F16 = 1; }
        public static native Bitmap createBitmap(int width, int height, int config);
        public static native Bitmap createBitmap(int[] colors, int width, int height, int config);
        public native void eraseColor(int color);
    }

    @JSClass(name = "StudioRect")
    public static class RectF implements JSObject {
        public RectF(float x, float y, float right, float bottom) {}
    }

    public static final class BlendMode { public static final String DST_IN = "destination-in"; }
    public static final class PorterDuff {
        public static final class Mode { public static final String ADD = "lighter"; }
    }

    @JSClass(name = "StudioBlend")
    public static class PorterDuffXfermode implements JSObject {
        public PorterDuffXfermode(String mode) {}
    }

    // The lens chooses its recorded or bitmap path based on the canvas.
    public static final class Build {
        public static final class VERSION { public static final int SDK_INT = 31; }
    }

    @JSClass(name = "StudioBlur")
    public static class RenderEffect implements JSObject {
        public static native RenderEffect createBlurEffect(float x, float y, int mode);
    }

    @JSClass(name = "StudioNode")
    public static class RenderNode implements JSObject {
        public RenderNode(String name) {}
        public native void setPosition(int left, int top, int right, int bottom);
        public native void setRenderEffect(RenderEffect effect);
        public native Canvas beginRecording();
        public native void endRecording();
    }

    @JSClass(name = "StudioCanvas")
    public static class Canvas implements JSObject {
        public static final class VertexMode { public static final int TRIANGLES = 0; }
        public Canvas(Bitmap image) {}
        public native boolean isHardwareAccelerated();
        public native int save();
        public native void restore();
        public native void restoreToCount(int checkpoint);
        public native int saveLayerAlpha(float x, float y, float r, float b, int alpha);
        public native void translate(float x, float y);
        public native void skew(float x, float y);
        public native void scale(float x, float y);
        public native void rotate(float degrees);
        public native void rotate(float degrees, float x, float y);
        public native void clipRect(float x, float y, float right, float bottom);
        public native void clipOutRect(float x, float y, float right, float bottom);
        public native void clipPath(Path path);
        public native void drawPath(Path path, Paint paint);
        public native void drawLine(float x, float y, float x2, float y2, Paint paint);
        public native void drawCircle(float x, float y, float radius, Paint paint);
        public native void drawRoundRect(float x, float y, float r, float b, float rx, float ry, Paint paint);
        public native void drawRect(float x, float y, float r, float b, Paint paint);
        public native void drawOval(float x, float y, float r, float b, Paint paint);
        public native void drawText(String text, float x, float baseline, Paint paint);
        public native void drawBitmap(Bitmap bitmap, float dx, float dy, Paint paint);
        public native void drawBitmap(Bitmap bitmap, RectF from, RectF to, Paint paint);
        public native void drawRenderNode(RenderNode node);
        public native void drawVertices(int mode, int count, @JSByRef float[] vertices,
                int start, float[] uv, int offset, @JSByRef int[] colors, int colorStart,
                @JSByRef short[] indices, int first, int size, Paint paint);
    }
}
