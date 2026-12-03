import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Service } from "@/types/service.types";
import { useLanguage } from "@/contexts/LanguageContext";
import { Loader2 } from "lucide-react";

interface ServiceDeleteDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  selectedService: Service | null;
  onConfirmDelete: () => Promise<void>;
  isDeleting?: boolean;
}

export const ServiceDeleteDialog = ({
  isOpen,
  onOpenChange,
  selectedService,
  onConfirmDelete,
  isDeleting = false,
}: ServiceDeleteDialogProps) => {
  const { language } = useLanguage();
  const isEs = language === "es";

  const handleConfirm = async () => {
    if (!isDeleting) {
      await onConfirmDelete();
    }
  };

  return (
    <AlertDialog open={isOpen} onOpenChange={onOpenChange}>
      <AlertDialogContent className="bg-card text-card-foreground border-border/80">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isEs
              ? "¿Estás seguro de eliminar este servicio?"
              : "Are you sure you want to delete this service?"}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-muted-foreground">
            {isEs
              ? "Esta acción no se puede deshacer. Se eliminará permanentemente "
              : "This action cannot be undone. This will permanently delete "}
            <span className="font-semibold text-foreground">{selectedService?.name}</span>{" "}
            {isEs ? "y todos sus registros de disponibilidad." : "and all of its uptime records."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="bg-secondary text-secondary-foreground" disabled={isDeleting}>
            {isEs ? "Cancelar" : "Cancel"}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={handleConfirm}
            disabled={isDeleting}
            className="bg-rose-600 text-white hover:bg-rose-500"
          >
            {isDeleting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {isEs ? "Eliminando..." : "Deleting..."}
              </>
            ) : isEs ? (
              "Eliminar"
            ) : (
              "Delete"
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
