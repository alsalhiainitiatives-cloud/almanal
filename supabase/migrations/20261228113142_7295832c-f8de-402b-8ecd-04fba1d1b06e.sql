ALTER TABLE public.lesson_assessments DISABLE TRIGGER update_lesson_assessments_updated_at;

UPDATE public.lesson_assessments
SET growth_level = performance_level, growth_colors = performance_colors
WHERE performance_level > 0 AND growth_level = 0;

UPDATE public.lesson_assessments
SET performance_level = growth_level, performance_colors = growth_colors
WHERE growth_level > 0 AND performance_level = 0;

ALTER TABLE public.lesson_assessments ENABLE TRIGGER update_lesson_assessments_updated_at;