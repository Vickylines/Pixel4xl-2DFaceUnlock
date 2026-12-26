import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.imageio.ImageIO;

/** Pack the 2x2 Android recording into a seekable, self-contained browser comparison. */
public final class ExportMotion {
    private static final int FRAMES = 213;
    private static final int STYLES = 4;
    private static final String MARKER = "__MOTION_RECORDING__";

    private final Map<String, Integer> images = new LinkedHashMap<>();
    private final int[][] reference = new int[STYLES][];
    private final int width;
    private final int height;
    private final BufferedImage background;

    ExportMotion(BufferedImage last) {
        background = last;
        width = last.getWidth() / 2;
        height = last.getHeight() / 2;
        for (int style = 0; style < STYLES; style++) reference[style] = read(last, style);
    }

    private int[] read(BufferedImage source, int style) {
        return source.getRGB(style % 2 * width, style / 2 * height, width, height, null, 0, width);
    }

    private static String png(BufferedImage image) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ImageIO.write(image, "png", bytes);
        return Base64.getEncoder().encodeToString(bytes.toByteArray());
    }

    // Every frame is independent. A seek requires the common background and at most one patch per style.
    private String patch(int[] pixels, int[] base) throws IOException {
        int left = width, right = -1, top = height, bottom = -1;
        for (int index = 0; index < pixels.length; index++) {
            if ((pixels[index] >>> 24) != 255) throw new IOException("Expected opaque Android stage");
            if (pixels[index] == base[index]) {
                pixels[index] = 0;
                continue;
            }
            int x = index % width;
            int y = index / width;
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
        }
        if (right < 0) return "null";
        int w = right - left + 1;
        int h = bottom - top + 1;
        BufferedImage box = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        box.setRGB(0, 0, w, h, pixels, top * width + left, width);
        int id = images.computeIfAbsent(png(box), key -> images.size());
        return "[" + id + "," + left + "," + top + "]";
    }

    private String frame(BufferedImage source) throws IOException {
        if (source.getWidth() != width * 2 || source.getHeight() != height * 2)
            throw new IOException("Frame dimensions changed during capture");
        List<String> layers = new ArrayList<>();
        for (int i = 0; i < STYLES; i++) layers.add(patch(read(source, i), reference[i]));
        return "[" + String.join(",", layers) + "]";
    }

    private String encode(Path input) throws IOException {
        List<String> frames = new ArrayList<>();
        for (int n = 0; n < FRAMES; n++) {
            frames.add(frame(ImageIO.read(input.resolve("frame-" + n + ".png").toFile())));
        }
        return "{\"base\":\"" + png(background) + "\",\"frames\":[" + String.join(",", frames)
            + "],\"images\":[\"" + String.join("\",\"", images.keySet()) + "\"]}";
    }

    public static void main(String[] args) throws IOException {
        if (args.length != 2) throw new IllegalArgumentException(
            "Usage from repository root: java tools/ExportMotion.java FRAME_DIRECTORY OUTPUT.html");
        Path input = Path.of(args[0]);
        Path output = Path.of(args[1]).toAbsolutePath();
        ImageIO.setUseCache(false);
        String page = Files.readString(Path.of("showcase/motion.html"), StandardCharsets.UTF_8);
        if (!page.contains(MARKER)) throw new IOException("Missing recording placeholder");
        BufferedImage last = ImageIO.read(input.resolve("frame-" + (FRAMES - 1) + ".png").toFile());
        ExportMotion export = new ExportMotion(last);
        String recording = export.encode(input);
        Files.createDirectories(output.getParent());
        Files.writeString(output, page.replace(MARKER, recording), StandardCharsets.UTF_8);
        System.out.printf("%d frames, %d styles, %d PNG patches, %,d bytes%n",
            FRAMES, STYLES, export.images.size(), Files.size(output));
    }
}
