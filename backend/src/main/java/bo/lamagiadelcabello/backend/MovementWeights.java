package bo.lamagiadelcabello.backend;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/** Conserva los movimientos más antiguos al reducir; amplía el último al aumentar. */
final class MovementWeights {
    private MovementWeights() {}

    static List<BigDecimal> resize(List<BigDecimal> original, BigDecimal target) {
        if (target.signum() < 0) throw new IllegalArgumentException("Peso negativo.");
        var result = new ArrayList<>(original);
        BigDecimal delta = target.subtract(original.stream().reduce(BigDecimal.ZERO, BigDecimal::add));
        if (result.isEmpty()) {
            if (target.signum() != 0) throw new IllegalArgumentException("Falta el movimiento de origen.");
            return result;
        }
        if (delta.signum() > 0) {
            int last = result.size() - 1;
            result.set(last, result.get(last).add(delta));
        } else {
            BigDecimal remove = delta.negate();
            for (int i = result.size() - 1; i >= 0 && remove.signum() > 0; i--) {
                BigDecimal taken = remove.min(result.get(i));
                result.set(i, result.get(i).subtract(taken));
                remove = remove.subtract(taken);
            }
        }
        return result;
    }
}
